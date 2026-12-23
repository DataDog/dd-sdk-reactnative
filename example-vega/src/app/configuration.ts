/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import {
    DatadogProviderConfiguration,
    PropagatorType,
    TrackingConsent
} from '@datadog/mobile-react-native-vega';

import { APPLICATION_ID, CLIENT_TOKEN, ENVIRONMENT } from '../ddCredentials';

export const configuration = new DatadogProviderConfiguration(
    CLIENT_TOKEN,
    ENVIRONMENT,
    TrackingConsent.GRANTED,
    {
        rumConfiguration: {
            applicationId: APPLICATION_ID,
            trackInteractions: true,
            trackResources: true,
            trackErrors: true,
            sessionSampleRate: 100,
            telemetrySampleRate: 100,
            nativeCrashReportEnabled: true,
            firstPartyHosts: [
                {
                    match: 'httpbin.org',
                    propagatorTypes: [
                        PropagatorType.B3MULTI,
                        PropagatorType.TRACECONTEXT
                    ]
                }
            ]
        },
        logsConfiguration: { bundleLogsWithRum: true }
    }
);
