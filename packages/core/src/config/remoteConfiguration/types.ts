/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

/**
 * Lowercase Datadog site names, as reported by the native SDKs.
 */
export type NormalizedSite =
    | 'us1'
    | 'us3'
    | 'us5'
    | 'eu1'
    | 'ap1'
    | 'ap2'
    | 'uk1'
    | 'us1_fed'
    | 'us2_fed';

/**
 * RUM values of a Remote Configuration document, validated by the native normalizer.
 */
export type RemoteConfigurationRumValues = {
    readonly telemetrySampleRate?: number;
    readonly trackInteractions?: boolean;
    readonly trackResources?: boolean;
    readonly trackErrors?: boolean;
    readonly trackFrustrations?: boolean;
    readonly trackBackgroundEvents?: boolean;
    readonly nativeCrashReportEnabled?: boolean;
    readonly trackNonFatalAnrs?: boolean;
    readonly trackWatchdogTerminations?: boolean;
    readonly trackMemoryWarnings?: boolean;
    readonly longTaskThresholdMs?: number;
    readonly nativeLongTaskThresholdMs?: number;
    readonly appHangThreshold?: number;
    readonly vitalsUpdateFrequency?: 'FREQUENT' | 'AVERAGE' | 'RARE' | 'NEVER';
};

/**
 * Session Replay values of a Remote Configuration document.
 * Session Replay validates and applies them; core does not.
 */
export type RemoteConfigurationSessionReplayValues = {
    readonly replaySampleRate?: number;
    readonly textAndInputPrivacyLevel?:
        | 'MASK_SENSITIVE_INPUTS'
        | 'MASK_ALL_INPUTS'
        | 'MASK_ALL';
    readonly imagePrivacyLevel?:
        | 'MASK_NONE'
        | 'MASK_NON_BUNDLED_ONLY'
        | 'MASK_ALL';
    readonly touchPrivacyLevel?: 'SHOW' | 'HIDE';
};

/**
 * Remote Configuration snapshot exposed by the native `DdSdk` module constants.
 */
export type RemoteConfigurationValues = {
    readonly id: string;
    readonly site: NormalizedSite;
    /**
     * Set when native initialization already decided whether the document was applied.
     */
    readonly nativeApplied: boolean | null;
    readonly rum?: RemoteConfigurationRumValues;
    readonly sessionReplay?: RemoteConfigurationSessionReplayValues;
};

export const REMOTE_CONFIGURATION_ID_KEY = '_dd.remote_configuration_id';
export const REMOTE_CONFIGURATION_APPLIED_KEY =
    '_dd.remote_configuration.applied';
