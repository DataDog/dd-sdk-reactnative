/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { InternalLog } from '../InternalLog';
import { SdkVerbosity } from '../config/types/SdkVerbosity';
import type { DdNativeFlagsType } from '../nativeModulesTypes';
import { getNativeDdFlags } from '../specs/NativeDdFlags';

import { processEvaluationContext } from './internal';
import type { EvaluationContextWarning, FlagCacheEntry } from './internal';
import type { EvaluationContext } from './types';

type FlagTrackingAssignment = Pick<
    FlagCacheEntry,
    'allocationKey' | 'variationKey' | 'doLog' | 'serialId'
>;
type TrackingMethod = 'trackExposure' | 'trackRumEvaluation';
type TrackingFailure =
    | 'missing native module'
    | 'unsupported native method'
    | 'native call failed';
const reportedWarnings = new Set<string>();

/** @internal Used by the matching-version OpenFeature tracking hooks. */
export function __ddTrackFlagExposure(
    clientName: string,
    key: string,
    flag: FlagTrackingAssignment,
    context: EvaluationContext
): void {
    const captured = processEvaluationContext(context, logContextWarning);
    submit('trackExposure', native =>
        native.trackExposure(
            clientName,
            key,
            flag,
            captured.targetingKey,
            captured.attributes ?? {}
        )
    );
}

/** @internal Used by the matching-version OpenFeature tracking hooks. */
export function __ddTrackFlagRumEvaluation(
    clientName: string,
    key: string,
    variant: string,
    context: EvaluationContext
): void {
    const captured = processEvaluationContext(context, logContextWarning);
    submit('trackRumEvaluation', native =>
        native.trackRumEvaluation(
            clientName,
            key,
            variant,
            captured.targetingKey,
            captured.attributes ?? {}
        )
    );
}

function submit(
    method: TrackingMethod,
    operation: (native: DdNativeFlagsType) => Promise<void>
): void {
    // Submit immediately. Evaluation must not wait for native acknowledgment or upload.
    try {
        const native = getNativeDdFlags();
        if (!native) {
            logTrackingFailure(method, 'missing native module');
            return;
        }
        if (typeof native[method] !== 'function') {
            logTrackingFailure(method, 'unsupported native method');
            return;
        }
        operation(native).catch(error =>
            logTrackingFailure(method, 'native call failed', error)
        );
    } catch (error) {
        logTrackingFailure(method, 'native call failed', error);
    }
}

function logTrackingFailure(
    method: TrackingMethod,
    reason: TrackingFailure,
    error?: unknown
): void {
    const failure = `${method}: ${reason}`;
    logWarningOnce(failure, () => {
        const detail = error instanceof Error ? `: ${error.message}` : '';
        return `Unable to submit flag tracking (${failure})${detail}. Ensure the native SDK supports the tracking hooks and Flags is enabled.`;
    });
}

function logContextWarning(
    reason: EvaluationContextWarning,
    message: string
): void {
    // Bound diagnostics by category, not by application-controlled attribute names.
    logWarningOnce(`context: ${reason}`, () => message);
}

function logWarningOnce(reason: string, message: () => string): void {
    if (
        InternalLog.verbosity === undefined ||
        InternalLog.verbosity === SdkVerbosity.ERROR ||
        reportedWarnings.has(reason)
    ) {
        return;
    }
    try {
        InternalLog.log(message(), SdkVerbosity.WARN);
        reportedWarnings.add(reason);
    } catch {
        // Diagnostics must not interrupt evaluation or reject native delivery promises.
    }
}
