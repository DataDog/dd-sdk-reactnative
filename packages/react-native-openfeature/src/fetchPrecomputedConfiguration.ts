/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import {
    acknowledgesExperimentationOptOut,
    parsePrecomputedConfigurationResponse,
    SUPPORTED_FLAGS_CAPABILITIES,
    timeStampNow
} from '@datadog/flagging-core';
import type {
    CanonicalFlagSelection,
    FlagSelection,
    FlagsConfiguration
} from '@datadog/flagging-core';
import {
    GeneralError,
    InvalidContextError,
    ParseError
} from '@openfeature/web-sdk';
import type { EvaluationContext } from '@openfeature/web-sdk';

import type { ConfigurationFetchLogger } from './configurationFetchTypes';
import {
    buildConfigurationUrl,
    defaultLogger,
    getCancellationErrorName,
    getErrorMessage,
    reportIgnoredSelection
} from './configurationFetchUtils';
import { readFlagSelection, reportSelectionError } from './flagSelection';
import { version } from './version';

const capabilities = [...SUPPORTED_FLAGS_CAPABILITIES].sort().join(',');
const assignmentAuthorizationFailed = 'ASSIGNMENT_AUTHORIZATION_FAILED';

export interface PrecomputedConfigurationFetchOptions {
    clientToken: string;
    env: string;
    /** The subject and attributes to precompute. JSON values are captured before the request. */
    context: EvaluationContext;
    applicationId?: string;
    /** Datadog site domain, such as 'datadoghq.eu'. Defaults to 'datadoghq.com'. */
    site?: string;
    /** Request matching tags or key patterns. Invalid or over-limit selections are not sent. */
    flagSelection?: FlagSelection;
    /** Reports selection and assignment-token diagnostics. Defaults to a prefixed console warning. */
    logger?: ConfigurationFetchLogger;
    fetch?: typeof globalThis.fetch;
    signal?: AbortSignal;
}

/** Fetches a context-bound snapshot once, without native initialization or tracking. */
export async function fetchPrecomputedConfiguration(
    options: PrecomputedConfigurationFetchOptions
): Promise<FlagsConfiguration> {
    const url = buildConfigurationUrl(options.site, options.env, 'precomputed');
    const logger = options.logger ?? defaultLogger;
    const captured = captureContext(options.context);
    const assignmentToken = normalizeAssignmentToken(
        captured.assignmentToken,
        logger
    );
    const selection = readFlagSelection(options.flagSelection, logger);
    const body = buildRequestBody(options.env, captured, selection);

    const fetchedAt = timeStampNow();
    const { response, authorizationRejected } = await sendRequest(
        url,
        body,
        options,
        assignmentToken
    );
    if (authorizationRejected) {
        throw Object.assign(
            new GeneralError('Assignment authorization failed'),
            {
                reason: assignmentAuthorizationFailed
            }
        );
    }

    const configuration = await readResponse(response, assignmentToken);
    if (configuration.precomputed) {
        configuration.precomputed.context = captured.context;
        configuration.precomputed.fetchedAt = fetchedAt;
        if (selection) {
            reportIgnoredSelection(response, logger);
        }
    }
    return configuration;
}

function buildRequestBody(
    env: string,
    { context, attributes }: ReturnType<typeof captureContext>,
    selection: CanonicalFlagSelection | undefined
): string {
    return JSON.stringify({
        data: {
            type: 'precompute-assignments-request',
            attributes: {
                env: { dd_env: env },
                source: { sdk_name: 'react-native', sdk_version: version },
                subject: {
                    targeting_key: context.targetingKey ?? '',
                    targeting_attributes: attributes
                },
                ...(selection && {
                    flag_selection: {
                        tags: selection.tags,
                        key_patterns: selection.keyPatterns
                    }
                })
            }
        }
    });
}

async function readResponse(
    response: Response,
    assignmentToken: string | undefined
): Promise<FlagsConfiguration> {
    if (!response.ok) {
        if (assignmentToken) {
            throw new GeneralError(
                `Failed to fetch flag configuration: HTTP ${response.status}`
            );
        }
        const message = await getErrorMessage(response);
        throw new GeneralError(
            `Failed to fetch flag configuration: ${message}`
        );
    }

    let parsed: ReturnType<typeof parsePrecomputedConfigurationResponse>;
    try {
        const responseBody = await response.json();
        parsed = parsePrecomputedConfigurationResponse(responseBody);
    } catch (error) {
        if (!assignmentToken) {
            throw error;
        }
        throw redactCredentialError(
            error,
            new ParseError('Assignment response is not valid JSON')
        );
    }

    if ('error' in parsed) {
        return { precomputedError: parsed.error };
    }
    // Like the current RN evaluator, this helper uses the default disabled experimentation policy.
    if (!acknowledgesExperimentationOptOut({ precomputed: parsed }, false)) {
        return {
            precomputedError:
                'The assignment response used a different experimentation opt-out policy'
        };
    }
    return { precomputed: parsed };
}

async function sendRequest(
    url: string,
    body: string,
    options: PrecomputedConfigurationFetchOptions,
    assignmentToken: string | undefined
): Promise<{ response: Response; authorizationRejected: boolean }> {
    const fetchImplementation = options.fetch ?? globalThis.fetch;
    try {
        const response = await fetchImplementation(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/vnd.api+json',
                'dd-client-token': options.clientToken,
                'DD-Client-Library-Language': 'react-native',
                'DD-Client-Library-Version': version,
                'X-DD-FEATURE-FLAGS-CAPABILITIES': capabilities,
                ...(options.applicationId && {
                    'dd-application-id': options.applicationId
                }),
                ...(assignmentToken && {
                    'DD-Assignment-Token': assignmentToken
                })
            },
            body,
            signal: options.signal
        });
        const authorizationRejected = await isAssignmentAuthorizationRejection(
            response
        );
        return { response, authorizationRejected };
    } catch (error) {
        if (!assignmentToken) {
            throw error;
        }
        throw redactCredentialError(
            error,
            new GeneralError(
                'Failed to fetch flag configuration: transport error'
            )
        );
    }
}

function captureContext(input: EvaluationContext) {
    const captured = tryCaptureContext(input);
    if (captured) {
        return captured;
    }
    throw new InvalidContextError(
        'Precomputed context must be a JSON-serializable object with an optional string targetingKey'
    );
}

function tryCaptureContext(input: EvaluationContext) {
    try {
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
            return undefined;
        }
        const assignmentToken = input.dd_assignment_token;
        const entries: Array<[string, unknown]> = [];
        const attributes: Array<[string, string]> = [];
        for (const key of Object.keys(input)) {
            if (key === 'dd_assignment_token') {
                continue;
            }
            const value = input[key];
            if (
                key === 'targetingKey' &&
                value !== undefined &&
                typeof value !== 'string'
            ) {
                return undefined;
            }
            const serialized =
                typeof value === 'string' ? value : JSON.stringify(value);
            if (serialized !== undefined) {
                const normalized =
                    typeof value === 'string' ? value : JSON.parse(serialized);
                attributes.push([
                    key,
                    typeof normalized === 'string' ? normalized : serialized
                ]);
                entries.push([key, normalized]);
            }
        }
        return {
            context: Object.fromEntries(entries) as EvaluationContext,
            attributes: Object.fromEntries(attributes),
            assignmentToken
        };
    } catch {
        return undefined;
    }
}

function normalizeAssignmentToken(
    value: unknown,
    logger: ConfigurationFetchLogger
): string | undefined {
    if (value === undefined || value === null || value === '') {
        return undefined;
    }
    if (typeof value === 'string' && /^[\x21-\x7e]+$/.test(value)) {
        return value;
    }
    reportSelectionError(
        logger,
        'Assignment token omitted: expected printable ASCII without whitespace. Continuing without an assignment token.'
    );
    return undefined;
}

function redactCredentialError(error: unknown, fallback: Error): Error {
    const name = getCancellationErrorName(error);
    if (!name) {
        return fallback;
    }
    const sanitized = new Error(
        name === 'AbortError'
            ? 'Assignment download aborted'
            : 'Assignment download timed out'
    );
    sanitized.name = name;
    return sanitized;
}

async function isAssignmentAuthorizationRejection(
    response: Response
): Promise<boolean> {
    if (response.status !== 401) {
        return false;
    }
    try {
        const body = await response.clone().json();
        return (
            Array.isArray(body?.errors) &&
            body.errors.some(
                (error: { code?: unknown } | null) =>
                    error?.code === assignmentAuthorizationFailed
            )
        );
    } catch (error) {
        if (getCancellationErrorName(error)) {
            throw error;
        }
        return false;
    }
}
