/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import type {
    CanonicalFlagSelection,
    FlagSelection,
    FlagSelectionError
} from '@datadog/flagging-core';
import {
    canonicalizeFlagSelection,
    MAX_FLAG_SELECTION_KEY_PATTERN_BYTES,
    MAX_FLAG_SELECTION_TAG_BYTES,
    MAX_FLAG_SELECTION_VALUES
} from '@datadog/flagging-core';

import type { ConfigurationFetchLogger } from './configurationFetchTypes';

// Fastly answers URLs over 8 KB with 414 URI Too Long: https://docs.fastly.com/products/network-services-resource-limits
// Keep encoding and this limit aligned with openfeature-js-client's transport/flagSelection.ts.
const MAX_RULES_URL_BYTES = 8192;

const LIMIT_DESCRIPTIONS: Record<FlagSelectionError, string> = {
    malformed_selection:
        'flagSelection must be an object with optional tags and keyPatterns string arrays',
    too_many_values: `each list accepts at most ${MAX_FLAG_SELECTION_VALUES} values`,
    invalid_key_pattern: `each key pattern is at most ${MAX_FLAG_SELECTION_KEY_PATTERN_BYTES} UTF-8 bytes`,
    invalid_tag: `each tag is at most ${MAX_FLAG_SELECTION_TAG_BYTES} UTF-8 bytes`
};

export function reportSelectionError(
    logger: ConfigurationFetchLogger,
    message: string
): void {
    try {
        logger.error(message);
    } catch {
        // Diagnostics must not prevent configuration loading or replace a fetch error.
    }
}

export function applyFlagSelection(
    url: string,
    input: FlagSelection | undefined,
    logger: ConfigurationFetchLogger
): { url: string; selected: boolean } {
    const drop = (
        reason: FlagSelectionError,
        limit = LIMIT_DESCRIPTIONS[reason]
    ) => {
        reportSelectionError(
            logger,
            `flagSelection was not sent (${reason}: ${limit}). Loading the full flag configuration.`
        );
        return { url, selected: false };
    };
    try {
        const selection = readFlagSelection(input, logger);
        if (!selection) {
            return { url, selected: false };
        }
        const params = [
            ...selection.tags.map(
                tag => `selected_flag_tags=${encodeQueryValue(tag)}`
            ),
            ...selection.keyPatterns.map(
                pattern =>
                    `selected_flag_key_patterns=${encodeQueryValue(pattern)}`
            )
        ];
        const selectedUrl = `${url}&${params.join('&')}`;
        // Percent-encoding makes the complete URL ASCII, so its length is its byte length.
        if (selectedUrl.length > MAX_RULES_URL_BYTES) {
            return drop(
                'too_many_values',
                `the request URL is at most ${MAX_RULES_URL_BYTES} bytes`
            );
        }
        return { url: selectedUrl, selected: true };
    } catch {
        // Getters, proxies, and encoding failures can expose caller data through raw errors.
        return drop('malformed_selection');
    }
}

export function readFlagSelection(
    input: FlagSelection | undefined,
    logger: ConfigurationFetchLogger
): CanonicalFlagSelection | undefined {
    let selection: CanonicalFlagSelection | undefined;
    let error: FlagSelectionError | undefined;
    try {
        ({ selection, error } = canonicalizeFlagSelection(input));
        // JSON accepts unpaired surrogates that a changing array getter can introduce
        // after canonicalizer validation. Validate the captured strings for both transports.
        if (selection) {
            for (const value of [...selection.tags, ...selection.keyPatterns]) {
                encodeURIComponent(value);
            }
        }
    } catch {
        error = 'malformed_selection';
    }
    if (error) {
        reportSelectionError(
            logger,
            `flagSelection was not sent (${error}: ${LIMIT_DESCRIPTIONS[error]}). Loading the full flag configuration.`
        );
    }
    return error ? undefined : selection;
}

function encodeQueryValue(value: string): string {
    return encodeURIComponent(value).replace(
        /[!'()*]/g,
        char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
    );
}
