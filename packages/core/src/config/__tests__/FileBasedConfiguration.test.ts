/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { PropagatorType } from '../../rum/types';
import {
    FileBasedConfiguration,
    formatPropagatorType
} from '../FileBasedConfiguration';

import configurationAllFields from './__fixtures__/configuration-all-fields.json';
import malformedConfiguration from './__fixtures__/malformed-configuration.json';

describe('FileBasedConfiguration', () => {
    describe('with user-specified configuration', () => {
        it('resolves configuration fields', () => {
            const configuration = new FileBasedConfiguration(
                configurationAllFields
            );

            expect(configuration).toMatchInlineSnapshot(`
                FileBasedConfiguration {
                  "additionalConfiguration": {
                    "another.property": "test",
                    "myProperty": 1,
                  },
                  "attributeEncoders": [],
                  "batchProcessingLevel": "LOW",
                  "batchSize": "SMALL",
                  "clientToken": "fake-client-token",
                  "env": "fake-env",
                  "initializationMode": "SYNC",
                  "instanceName": "test-instance",
                  "logsConfiguration": LogsConfiguration {
                    "bundleLogsWithRum": true,
                    "bundleLogsWithTraces": true,
                    "customEndpoint": "https://example.com/logs",
                    "logEventMapper": null,
                  },
                  "proxyConfiguration": undefined,
                  "rumConfiguration": RumConfiguration {
                    "actionEventMapper": null,
                    "actionNameAttribute": "action-name-attr",
                    "appHangThreshold": 123,
                    "applicationId": "fake-app-id",
                    "customEndpoint": "https://example.com/rum",
                    "errorEventMapper": null,
                    "firstPartyHosts": [
                      {
                        "match": "example.com",
                        "propagatorTypes": [
                          "b3multi",
                          "tracecontext",
                        ],
                      },
                    ],
                    "headerCaptureRules": [
                      {
                        "type": "defaults",
                      },
                      {
                        "forURLs": [
                          "api.example.com",
                        ],
                        "headers": [
                          "x-request-id",
                        ],
                        "type": "matchResponseHeaders",
                      },
                    ],
                    "initialResourceThreshold": 456,
                    "longTaskThresholdMs": 44,
                    "nativeCrashReportEnabled": true,
                    "nativeInteractionTracking": true,
                    "nativeIosResourceTracking": true,
                    "nativeIosResourceTrackingDisallowList": [
                      "https://3p.example.com/*",
                    ],
                    "nativeLongTaskThresholdMs": 789,
                    "nativeViewTracking": true,
                    "resourceEventMapper": null,
                    "resourceTraceSampleRate": 33,
                    "sessionSampleRate": 100,
                    "telemetrySampleRate": 20,
                    "trackAnonymousUser": false,
                    "trackBackgroundEvents": true,
                    "trackErrors": true,
                    "trackFetchResources": true,
                    "trackFrustrations": true,
                    "trackInteractions": true,
                    "trackMemoryWarnings": false,
                    "trackNonFatalAnrs": true,
                    "trackResources": true,
                    "trackWatchdogTerminations": true,
                    "unstable_timeseries": {
                      "collectTypes": [
                        "cpu",
                      ],
                    },
                    "useAccessibilityLabel": false,
                    "vitalsUpdateFrequency": "NEVER",
                  },
                  "service": "my-custom-service",
                  "site": "US5",
                  "traceConfiguration": TraceConfiguration {
                    "customEndpoint": "https://example.com/trace",
                  },
                  "trackingConsent": "not_granted",
                  "uploadFrequency": "RARE",
                  "verbosity": "warn",
                  "version": "1.2.3",
                  "versionSuffix": "test-suffix",
                }
            `);
        });

        it('prints a warning message when the configuration file cannot be parsed correctly', () => {
            const warnSpy = jest.spyOn(console, 'warn');
            const config = new FileBasedConfiguration({
                configuration: malformedConfiguration
            });

            expect(config).not.toBeUndefined();
            expect(warnSpy).toHaveBeenCalledTimes(2);
            expect(warnSpy).toHaveBeenCalledWith(
                'DATADOG: Warning - Malformed json configuration file - `clientToken`, `env` and `trackingConsent` are mandatory Core SDK properties.'
            );
            expect(warnSpy).toHaveBeenCalledWith(
                'DATADOG: Warning - Malformed RUM File Configuration - `applicationId` is undefined.'
            );
        });

        it('resolves all properties from a given configuration', () => {
            const config = new FileBasedConfiguration({
                configuration: {
                    rumConfiguration: {
                        useAccessibilityLabel: false,
                        trackInteractions: true,
                        trackResources: true,
                        trackErrors: true,
                        applicationId: 'fake-app-id',
                        longTaskThresholdMs: 44,
                        actionNameAttribute: 'action-name-attr',
                        resourceTraceSampleRate: 33,
                        firstPartyHosts: [
                            {
                                match: 'example.com',
                                propagatorTypes: [
                                    'B3MULTI',
                                    'TRACECONTEXT',
                                    'B3',
                                    'DATADOG'
                                ]
                            }
                        ]
                    },
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    trackingConsent: 'NOT_GRANTED',
                    site: 'US5',
                    verbosity: 'WARN',
                    traceConfiguration: {}
                }
            });
            expect(config).toMatchInlineSnapshot(`
                FileBasedConfiguration {
                  "additionalConfiguration": {},
                  "attributeEncoders": [],
                  "batchProcessingLevel": "MEDIUM",
                  "batchSize": "MEDIUM",
                  "clientToken": "fake-client-token",
                  "env": "fake-env",
                  "initializationMode": "SYNC",
                  "instanceName": undefined,
                  "logsConfiguration": undefined,
                  "proxyConfiguration": undefined,
                  "rumConfiguration": RumConfiguration {
                    "actionEventMapper": null,
                    "actionNameAttribute": "action-name-attr",
                    "appHangThreshold": undefined,
                    "applicationId": "fake-app-id",
                    "customEndpoint": undefined,
                    "errorEventMapper": null,
                    "firstPartyHosts": [
                      {
                        "match": "example.com",
                        "propagatorTypes": [
                          "b3multi",
                          "tracecontext",
                          "b3",
                          "datadog",
                        ],
                      },
                    ],
                    "headerCaptureRules": undefined,
                    "initialResourceThreshold": undefined,
                    "longTaskThresholdMs": 44,
                    "nativeCrashReportEnabled": false,
                    "nativeInteractionTracking": false,
                    "nativeIosResourceTracking": undefined,
                    "nativeIosResourceTrackingDisallowList": undefined,
                    "nativeLongTaskThresholdMs": 200,
                    "nativeViewTracking": false,
                    "resourceEventMapper": null,
                    "resourceTraceSampleRate": 33,
                    "sessionSampleRate": 100,
                    "telemetrySampleRate": 20,
                    "trackAnonymousUser": undefined,
                    "trackBackgroundEvents": false,
                    "trackErrors": true,
                    "trackFetchResources": false,
                    "trackFrustrations": true,
                    "trackInteractions": true,
                    "trackMemoryWarnings": true,
                    "trackNonFatalAnrs": undefined,
                    "trackResources": true,
                    "trackWatchdogTerminations": false,
                    "unstable_timeseries": undefined,
                    "useAccessibilityLabel": false,
                    "vitalsUpdateFrequency": "AVERAGE",
                  },
                  "service": undefined,
                  "site": "US5",
                  "traceConfiguration": TraceConfiguration {
                    "customEndpoint": undefined,
                  },
                  "trackingConsent": "not_granted",
                  "uploadFrequency": "AVERAGE",
                  "verbosity": "warn",
                  "version": undefined,
                  "versionSuffix": undefined,
                }
            `);
        });

        it('applies default values when parsing minimal configuration', () => {
            const config = new FileBasedConfiguration({
                configuration: {
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    rumConfiguration: {
                        applicationId: 'fake-app-id'
                    }
                }
            });
            expect(config).toMatchInlineSnapshot(`
                FileBasedConfiguration {
                  "additionalConfiguration": {},
                  "attributeEncoders": [],
                  "batchProcessingLevel": "MEDIUM",
                  "batchSize": "MEDIUM",
                  "clientToken": "fake-client-token",
                  "env": "fake-env",
                  "initializationMode": "SYNC",
                  "instanceName": undefined,
                  "logsConfiguration": undefined,
                  "proxyConfiguration": undefined,
                  "rumConfiguration": RumConfiguration {
                    "actionEventMapper": null,
                    "actionNameAttribute": undefined,
                    "appHangThreshold": undefined,
                    "applicationId": "fake-app-id",
                    "customEndpoint": undefined,
                    "errorEventMapper": null,
                    "firstPartyHosts": [],
                    "headerCaptureRules": undefined,
                    "initialResourceThreshold": undefined,
                    "longTaskThresholdMs": 0,
                    "nativeCrashReportEnabled": false,
                    "nativeInteractionTracking": false,
                    "nativeIosResourceTracking": undefined,
                    "nativeIosResourceTrackingDisallowList": undefined,
                    "nativeLongTaskThresholdMs": 200,
                    "nativeViewTracking": false,
                    "resourceEventMapper": null,
                    "resourceTraceSampleRate": 100,
                    "sessionSampleRate": 100,
                    "telemetrySampleRate": 20,
                    "trackAnonymousUser": undefined,
                    "trackBackgroundEvents": false,
                    "trackErrors": false,
                    "trackFetchResources": false,
                    "trackFrustrations": true,
                    "trackInteractions": false,
                    "trackMemoryWarnings": true,
                    "trackNonFatalAnrs": undefined,
                    "trackResources": false,
                    "trackWatchdogTerminations": false,
                    "unstable_timeseries": undefined,
                    "useAccessibilityLabel": true,
                    "vitalsUpdateFrequency": "AVERAGE",
                  },
                  "service": undefined,
                  "site": "US1",
                  "traceConfiguration": undefined,
                  "trackingConsent": "granted",
                  "uploadFrequency": "AVERAGE",
                  "verbosity": undefined,
                  "version": undefined,
                  "versionSuffix": undefined,
                }
            `);
        });

        it('leaves nativeIosResourceTracking undefined when not set', () => {
            const config = new FileBasedConfiguration({
                configuration: {
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    rumConfiguration: {
                        applicationId: 'fake-app-id'
                    }
                }
            });
            expect(config.rumConfiguration).toHaveProperty(
                'nativeIosResourceTracking',
                undefined
            );
        });

        it.each([true, false])(
            'passes nativeIosResourceTracking through when set to %s',
            value => {
                const config = new FileBasedConfiguration({
                    configuration: {
                        env: 'fake-env',
                        clientToken: 'fake-client-token',
                        rumConfiguration: {
                            applicationId: 'fake-app-id',
                            nativeIosResourceTracking: value
                        }
                    }
                });
                expect(config.rumConfiguration?.nativeIosResourceTracking).toBe(
                    value
                );
            }
        );

        it('leaves nativeIosResourceTrackingDisallowList undefined when not set', () => {
            const config = new FileBasedConfiguration({
                configuration: {
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    rumConfiguration: {
                        applicationId: 'fake-app-id'
                    }
                }
            });
            expect(config.rumConfiguration).toHaveProperty(
                'nativeIosResourceTrackingDisallowList',
                undefined
            );
        });

        it('passes nativeIosResourceTrackingDisallowList through when set', () => {
            const disallowList = [
                'https://3p.example.com/*',
                'https://cdn.example.com/a'
            ];
            const config = new FileBasedConfiguration({
                configuration: {
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    rumConfiguration: {
                        applicationId: 'fake-app-id',
                        nativeIosResourceTrackingDisallowList: disallowList
                    }
                }
            });
            expect(
                config.rumConfiguration?.nativeIosResourceTrackingDisallowList
            ).toEqual(disallowList);
        });

        it('leaves headerCaptureRules undefined when not set', () => {
            const config = new FileBasedConfiguration({
                configuration: {
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    rumConfiguration: {
                        applicationId: 'fake-app-id'
                    }
                }
            });
            expect(config.rumConfiguration?.headerCaptureRules).toBeUndefined();
        });

        it('passes the headerCaptureRules defaults preset through', () => {
            const config = new FileBasedConfiguration({
                configuration: {
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    rumConfiguration: {
                        applicationId: 'fake-app-id',
                        headerCaptureRules: 'defaults'
                    }
                }
            });
            expect(config.rumConfiguration?.headerCaptureRules).toBe(
                'defaults'
            );
        });

        it('passes headerCaptureRules rules through', () => {
            const rules = [
                {
                    type: 'matchRequestHeaders',
                    headers: ['x-device-id'],
                    forURLs: ['api.example.com/v2']
                }
            ];
            const config = new FileBasedConfiguration({
                configuration: {
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    rumConfiguration: {
                        applicationId: 'fake-app-id',
                        headerCaptureRules: rules
                    }
                }
            });
            expect(config.rumConfiguration?.headerCaptureRules).toEqual(rules);
        });

        it('applies event mappers to configuration when provided', () => {
            const actionEventMapper = () => null;
            const errorEventMapper = () => null;
            const resourceEventMapper = () => null;
            const config = new FileBasedConfiguration({
                configuration: {
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    rumConfiguration: {
                        applicationId: 'fake-app-id'
                    }
                },
                actionEventMapper,
                errorEventMapper,
                resourceEventMapper
            });
            expect(config.rumConfiguration?.actionEventMapper).toBe(
                actionEventMapper
            );
            expect(config.rumConfiguration?.errorEventMapper).toBe(
                errorEventMapper
            );
            expect(config.rumConfiguration?.resourceEventMapper).toBe(
                resourceEventMapper
            );
        });

        it('prints a warning message when the configuration file cannot be parsed correctly', () => {
            expect(
                () =>
                    new FileBasedConfiguration({
                        configuration: {
                            applicationId: 'fake-app-id',
                            env: 'fake-env',
                            clientToken: 'fake-client-token'
                        }
                    })
            ).not.toThrow();
        });

        it('prints a warning message when the first party hosts contain unknown propagator types', () => {
            const config = new FileBasedConfiguration({
                configuration: {
                    env: 'fake-env',
                    clientToken: 'fake-client-token',
                    rumConfiguration: {
                        applicationId: 'fake-app-id',
                        firstPartyHosts: [
                            {
                                match: 'example.com',
                                propagatorTypes: ['UNKNOWN']
                            }
                        ]
                    }
                }
            });
            expect(config.rumConfiguration?.firstPartyHosts).toHaveLength(0);
        });
    });

    describe('formatPropagatorType', () => {
        it('formats all propagatorTypes correctly', () => {
            Object.values(PropagatorType).forEach(propagator => {
                expect(formatPropagatorType(propagator)).not.toBeNull();
            });
        });
    });
});
