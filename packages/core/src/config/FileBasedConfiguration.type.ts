/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */
import type { FirstPartyHost } from '../rum/types';

import type { CoreConfigurationOptions } from './features/CoreConfiguration.type';
import type { HeaderCaptureRule } from './features/RumConfiguration.type';
import type {
    BatchProcessingLevel,
    BatchSize,
    ProxyConfiguration,
    SdkVerbosity,
    TimeseriesConfiguration,
    TrackingConsent,
    UploadFrequency,
    VitalsUpdateFrequency
} from './types';

export interface JsonConfiguration extends CoreConfigurationOptions {
    clientToken: string;
    env: string;
    trackingConsent?: TrackingConsent;
    verbosity?: SdkVerbosity;
    service?: string;
    site?: string;
    batchSize?: BatchSize;
    batchProcessingLevel?: BatchProcessingLevel;
    proxyConfiguration?: ProxyConfiguration;
    uploadFrequency?: UploadFrequency;
    version?: string;
    versionSuffix?: string;
    rumConfiguration?: {
        applicationId: string;
        useAccessibilityLabel?: boolean;
        trackInteractions?: boolean;
        trackResources?: boolean;
        trackFetchResources?: boolean;
        trackErrors?: boolean;
        longTaskThresholdMs?: number;
        actionNameAttribute?: string;
        appHangThreshold?: number;
        firstPartyHosts?: FirstPartyHost[];
        headerCaptureRules?: 'defaults' | HeaderCaptureRule[];
        initialResourceThreshold?: number;
        trackMemoryWarnings?: boolean;
        nativeCrashReportEnabled?: boolean;
        nativeLongTaskThresholdMs?: number;
        nativeViewTracking?: boolean;
        nativeInteractionTracking?: boolean;
        nativeIosResourceTracking?: boolean;
        nativeIosResourceTrackingDisallowList?: string[];
        customEndpoint?: string;
        sessionSampleRate?: number;
        resourceTraceSampleRate?: number;
        trackAnonymousUser?: boolean;
        trackBackgroundEvents?: boolean;
        trackFrustrations?: boolean;
        trackNonFatalAnrs?: boolean;
        trackWatchdogTerminations?: boolean;
        vitalsUpdateFrequency?: VitalsUpdateFrequency;
        telemetrySampleRate?: number;
        unstable_timeseries?: TimeseriesConfiguration;
    };
    traceConfiguration?: {
        customEndpoint?: string;
    };
    logsConfiguration?: {
        bundleLogsWithRum?: boolean;
        bundleLogsWithTraces?: boolean;
        customEndpoint?: string;
    };
}
