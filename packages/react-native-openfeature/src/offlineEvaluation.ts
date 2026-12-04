/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import {
    configMatchesContext,
    configurationFromString,
    configurationToString
} from '@datadog/flagging-core';
import type {
    FlagsConfiguration,
    PrecomputedFlag
} from '@datadog/flagging-core';
import { InternalLog, SdkVerbosity } from '@datadog/mobile-react-native';
import type {
    EvaluationContext,
    FlagsClient,
    FlagDetails
} from '@datadog/mobile-react-native';
import { ErrorCode, OpenFeatureError } from '@openfeature/web-sdk';
import type {
    EvaluationContext as OFEvaluationContext,
    FlagValueType,
    JsonValue,
    Logger,
    ResolutionDetails
} from '@openfeature/web-sdk';

import { DatadogCoreEvaluationProvider } from './datadogCoreProvider';
import { withoutAssignmentToken } from './mappers';
import { requiresEncodedPrecomputedEvaluation } from './precomputedEncoding';

// Keep the bridge contract owned by FlagsClient; no OpenFeature dependency enters the core SDK.
type CreateEvaluator = Parameters<FlagsClient['__ddSetOfflineEvaluator']>[0];
type CompatibilityHelpers = Parameters<CreateEvaluator>[0];
type OfflineEvaluator = ReturnType<CreateEvaluator>;
type FlagCache = ReturnType<CompatibilityHelpers['decodePrecomputedFlags']>;
type FlagCacheEntry = FlagCache extends Map<string, infer Entry>
    ? Entry
    : never;

const logger: Logger = {
    debug: message => InternalLog.log(String(message), SdkVerbosity.DEBUG),
    info: message => InternalLog.log(String(message), SdkVerbosity.INFO),
    warn: message => InternalLog.log(String(message), SdkVerbosity.WARN),
    error: message => InternalLog.log(String(message), SdkVerbosity.ERROR)
};

/**
 * Compatibility adapter for the released offline provider. DatadogCoreProvider owns evaluation;
 * the named FlagsClient owns this adapter and native exposure/RUM delivery. Only the legacy
 * precomputed input/context normalization and native tracking representation are adapted here.
 */
export class OfflineEvaluation implements OfflineEvaluator {
    private readonly core = new DatadogCoreEvaluationProvider();
    private readonly configuration: FlagsConfiguration;
    private precomputedFlags: FlagCache = new Map();
    private context: EvaluationContext = { targetingKey: '', attributes: {} };
    private coreContext: OFEvaluationContext = {};
    // Whether the active context selects the precomputed snapshot. Fixed until the next reconcile.
    private servesPrecomputed = false;

    constructor(
        configuration: FlagsConfiguration,
        helpers: CompatibilityHelpers
    ) {
        this.configuration = { ...configuration };
        const precomputed = configuration?.precomputed;
        if (
            !precomputed &&
            !this.configuration.rules &&
            this.configuration.configurationError === undefined &&
            this.configuration.precomputedError === undefined &&
            this.configuration.rulesError === undefined
        ) {
            // A bare {} has no capability. The precomputed-only parser returns it for a rules-only wire.
            InternalLog.log(
                'DatadogOfflineOpenFeatureProvider received no precomputed or rules configuration. The root configurationFromString is precomputed-only; parse rules-based wires with configurationFromString from the /rules-based entry point.',
                SdkVerbosity.WARN
            );
        }
        if (precomputed) {
            try {
                if (requiresEncodedPrecomputedEvaluation(precomputed)) {
                    // Use the public codec for encoded validation, not core's internal parser.
                    // Embedded context is normalized below, as for legacy plaintext snapshots.
                    const parsed = configurationFromString(
                        configurationToString({
                            precomputed: { ...precomputed, context: undefined }
                        })
                    );
                    if (!parsed.precomputed) {
                        throw new Error(parsed.precomputedError);
                    }
                    this.configuration.precomputed = {
                        ...parsed.precomputed,
                        flagErrors: {
                            ...precomputed.flagErrors,
                            ...parsed.precomputed.flagErrors
                        }
                    };
                } else {
                    this.precomputedFlags = helpers.decodePrecomputedFlags(
                        precomputed.response as Parameters<
                            CompatibilityHelpers['decodePrecomputedFlags']
                        >[0]
                    );
                    const flags: Record<
                        string,
                        PrecomputedFlag
                    > = Object.fromEntries(
                        Array.from(this.precomputedFlags, ([key, flag]) => [
                            key,
                            {
                                allocationKey: flag.allocationKey,
                                variationKey: flag.variationKey,
                                // The released client checks the value's runtime type, including integer/float
                                // aliases and object-typed payloads containing primitives. Keep that behavior.
                                variationType: typeof flag.value as FlagValueType,
                                variationValue: flag.value as JsonValue,
                                reason: flag.reason,
                                doLog: flag.doLog,
                                // flagging-core needs the numeric wire ID; the bridge uses a decimal string.
                                serialId:
                                    precomputed.response.data.attributes.flags[
                                        key
                                    ]?.serialId
                            }
                        ])
                    );
                    this.configuration.precomputed = {
                        ...precomputed,
                        // The native decoder omits malformed entries; flagging-core's parser reports them.
                        flagErrors: precomputed.flagErrors,
                        response: {
                            data: {
                                attributes: {
                                    createdAt:
                                        precomputed.response.data.attributes
                                            .createdAt,
                                    flags
                                }
                            }
                        }
                    };
                }
                this.configuration.precomputed.context = precomputed.context
                    ? toOpenFeatureContext(
                          helpers.normalizeWireContext(precomputed.context)
                      )
                    : undefined;
            } catch (error) {
                // A malformed precomputed branch must not hide a usable rules branch.
                this.configuration.precomputed = undefined;
                this.configuration.precomputedError =
                    error instanceof Error ? error.message : String(error);
            }
        }
        this.core.setConfiguration(this.configuration);
    }

    reconcile(
        context: EvaluationContext | undefined,
        hasTargetingKey = typeof context?.targetingKey === 'string'
    ): ReturnType<OfflineEvaluator['reconcile']> {
        // An omitted override adopts the normalized embedded context. Rules-only configurations
        // must not invent an anonymous subject: missing and explicitly empty keys differ.
        const embedded = this.configuration.precomputed?.context;
        const resolvedContext =
            context ??
            (embedded
                ? {
                      targetingKey: embedded.targetingKey ?? '',
                      attributes: withoutTargetingKey(embedded)
                  }
                : { targetingKey: '', attributes: {} });
        const normalizedContext = toOpenFeatureContext(resolvedContext);
        this.context = {
            targetingKey: resolvedContext.targetingKey,
            attributes: withoutTargetingKey(normalizedContext)
        };
        // Snapshot matching retains released normalization/adoption. Only rules fallback uses the
        // original subject presence; native tracking still receives the normalized context.
        this.coreContext =
            configMatchesContext(this.configuration, normalizedContext) ||
            hasTargetingKey === true
                ? normalizedContext
                : withoutTargetingKey(normalizedContext);
        this.servesPrecomputed = configMatchesContext(
            this.configuration,
            this.coreContext
        );
        try {
            // Synchronous validation preserves the offline provider's context-change lifecycle.
            this.core.onContextChange({}, this.coreContext);
            return { status: 'ready' };
        } catch (error) {
            const code =
                error instanceof OpenFeatureError
                    ? error.code
                    : ErrorCode.GENERAL;
            return {
                status: 'error',
                errorCode:
                    code === ErrorCode.INVALID_CONTEXT ||
                    code === ErrorCode.PROVIDER_NOT_READY ||
                    code === ErrorCode.PARSE_ERROR
                        ? code
                        : ErrorCode.GENERAL
            };
        }
    }

    evaluate<T>(
        key: string,
        defaultValue: T,
        type: FlagValueType
    ): {
        details: FlagDetails<T>;
        exposure?: { flag: FlagCacheEntry; context: EvaluationContext };
    } {
        const context = this.coreContext;
        const result = this.resolve(key, defaultValue, type, context);
        const allocationKey = result.flagMetadata?.allocationKey;
        const details: FlagDetails<T> = {
            key,
            value: result.value,
            reason: result.reason ?? 'UNKNOWN',
            variant: result.variant,
            allocationKey:
                typeof allocationKey === 'string' ? allocationKey : undefined,
            errorCode: result.errorCode,
            errorMessage: result.errorMessage
        };
        if (
            result.errorCode ||
            typeof allocationKey !== 'string' ||
            result.variant === undefined
        ) {
            return { details };
        }

        // Reuse original precomputed tracking metadata (including extraLogging and variationType).
        // A rules result has no native cache entry, so build the same native tracking shape from
        // the actual evaluated result, never from the fallback/default value.
        const precomputed = this.servesPrecomputed
            ? this.precomputedFlags.get(key)
            : undefined;
        const serialId = result.flagMetadata?.__dd_split_serial_id;
        const serial =
            typeof serialId === 'number' &&
            Number.isSafeInteger(serialId) &&
            serialId >= 0
                ? { serialId: String(serialId) }
                : {};
        const flag: FlagCacheEntry = precomputed
            ? { ...precomputed, ...serial }
            : {
                  key,
                  value: result.value,
                  allocationKey,
                  variationKey: result.variant,
                  variationType:
                      this.servesPrecomputed &&
                      typeof result.flagMetadata?.variationType === 'string'
                          ? result.flagMetadata.variationType
                          : type,
                  variationValue:
                      typeof result.value === 'object'
                          ? JSON.stringify(result.value)
                          : String(result.value),
                  reason: result.reason ?? 'UNKNOWN',
                  doLog: result.flagMetadata?.doLog === true,
                  extraLogging: {},
                  ...serial
              };
        // Even doLog=false evaluations reach native code: RUM tracking is independent of exposures.
        return { details, exposure: { flag, context: this.context } };
    }

    private resolve<T>(
        key: string,
        defaultValue: T,
        type: FlagValueType,
        context: OFEvaluationContext
    ): ResolutionDetails<T> {
        // FlagsClient's typed getters guarantee the default's type. OpenFeature's object method
        // additionally relies on the caller's JSON shape, just as DatadogCoreProvider does.
        switch (type) {
            case 'boolean':
                return this.core.resolveBooleanEvaluation(
                    key,
                    defaultValue as boolean,
                    context,
                    logger
                ) as ResolutionDetails<T>;
            case 'string':
                return this.core.resolveStringEvaluation(
                    key,
                    defaultValue as string,
                    context,
                    logger
                ) as ResolutionDetails<T>;
            case 'number':
                return this.core.resolveNumberEvaluation(
                    key,
                    defaultValue as number,
                    context,
                    logger
                ) as ResolutionDetails<T>;
            case 'object':
                return this.core.resolveObjectEvaluation(
                    key,
                    defaultValue as JsonValue,
                    context,
                    logger
                ) as ResolutionDetails<T>;
        }
    }
}

function toOpenFeatureContext(context: EvaluationContext): OFEvaluationContext {
    return withoutAssignmentToken({
        ...context.attributes,
        targetingKey: context.targetingKey
    });
}

function withoutTargetingKey(
    context: OFEvaluationContext
): NonNullable<EvaluationContext['attributes']> {
    const { targetingKey, ...attributes } = context;
    // This context has already passed through FlagsClient's primitive-only normalization.
    return attributes as NonNullable<EvaluationContext['attributes']>;
}
