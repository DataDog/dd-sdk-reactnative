/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { version as reactNativeVersion } from 'react-native/package.json';
import { NativeModules } from 'react-native';

import { DdSdkReactNative } from '../DdSdkReactNative';
import { DatadogProviderConfiguration } from '../config/DatadogProviderConfiguration';
import { FileBasedConfiguration } from '../config/FileBasedConfiguration';
import type { DdSdkNativeConfiguration } from '../config/features/CoreConfigurationNative';
import { CoreConfiguration } from '../config/features/CoreConfiguration';
import { RumConfiguration } from '../config/features/RumConfiguration';
import { InitializationMode } from '../config/types';
import { DdRumErrorTracking } from '../rum/instrumentation/DdRumErrorTracking';
import { DdRumUserInteractionTracking } from '../rum/instrumentation/interactionTracking/DdRumUserInteractionTracking';
import { DdRumResourceTracking } from '../rum/instrumentation/resourceTracking/DdRumResourceTracking';
import { mockIdleCallback } from '../sdk/DatadogProvider/__tests__/__utils__/renderWithProvider';
import { GlobalState } from '../sdk/GlobalState/GlobalState';

jest.mock('../InternalLog');

jest.mock(
    '../rum/instrumentation/interactionTracking/DdRumUserInteractionTracking',
    () => ({
        DdRumUserInteractionTracking: {
            startTracking: jest.fn()
        }
    })
);

jest.mock(
    '../rum/instrumentation/resourceTracking/DdRumResourceTracking',
    () => ({
        DdRumResourceTracking: {
            startTracking: jest.fn(),
            updateTrackingContext: jest.fn()
        }
    })
);

jest.mock('../rum/instrumentation/DdRumErrorTracking', () => ({
    DdRumErrorTracking: {
        startTracking: jest.fn()
    }
}));

const STATE_SYMBOL = Symbol.for('com.datadog.reactnative.remoteConfiguration');
const RC_ID_KEY = '_dd.remote_configuration_id';
const APPLIED_KEY = '_dd.remote_configuration.applied';
const g = (globalThis as unknown) as Record<PropertyKey, unknown>;

const flushPromises = () =>
    new Promise<void>(jest.requireActual('timers').setImmediate);

const getPayload = (): DdSdkNativeConfiguration => {
    expect(NativeModules.DdSdk.initialize).toHaveBeenCalledTimes(1);
    return NativeModules.DdSdk.initialize.mock.calls[0][0];
};

// The SDK version changes with every release.
const getPayloadForSnapshot = () => {
    const payload = getPayload() as any;
    const { '_dd.sdk_version': _, ...additionalConfiguration } =
        payload.additionalConfiguration ?? {};
    return { ...payload, additionalConfiguration };
};

const createProviderConfiguration = (
    initializationMode: InitializationMode = InitializationMode.SYNC
) => {
    const configuration = new DatadogProviderConfiguration(
        'fake-token',
        'fake-env'
    );
    configuration.initializationMode = initializationMode;
    configuration.rumConfiguration = new RumConfiguration(
        'fake-app-id',
        true,
        true,
        true
    );
    configuration.additionalConfiguration = { custom: 'value' };
    return configuration;
};

const createFileBasedConfiguration = () =>
    new FileBasedConfiguration({
        configuration: {
            clientToken: 'fake-token',
            env: 'fake-env',
            trackingConsent: 'granted',
            rumConfiguration: {
                applicationId: 'fake-app-id',
                trackInteractions: true,
                trackResources: true,
                trackErrors: true
            }
        }
    });

const features = {
    rumConfiguration: {
        trackInteractions: true,
        trackResources: true,
        trackErrors: true
    },
    logsConfiguration: {}
};

const partialConfiguration = {
    clientToken: 'fake-token',
    env: 'fake-env',
    rumConfiguration: { applicationId: 'fake-app-id' }
};

const remoteSnapshot = {
    id: 'rc-id',
    site: 'us1',
    nativeApplied: null as boolean | null,
    rum: { trackResources: false, telemetrySampleRate: 100 }
};

const setSnapshot = (snapshot: unknown) => {
    NativeModules.DdSdk.getConstants.mockReturnValue({
        remoteConfiguration: JSON.stringify(snapshot)
    });
};

const getAppliedState = () =>
    (g[STATE_SYMBOL] as { applied: boolean | null } | undefined)?.applied;

const withRcId = <T extends { additionalConfiguration?: object }>(
    configuration: T,
    rcId = 'rc-id'
): T => {
    configuration.additionalConfiguration = {
        ...configuration.additionalConfiguration,
        [RC_ID_KEY]: rcId
    };
    return configuration;
};

beforeEach(() => {
    GlobalState.isInitialized = false;
    DdSdkReactNative['wasAutoInstrumented'] = false;
    DdSdkReactNative['features'] = undefined;
    delete g[STATE_SYMBOL];
    NativeModules.DdSdk.getConstants.mockReset();
    NativeModules.DdSdk.getConstants.mockReturnValue({});
    NativeModules.DdSdk.initialize.mockReset();
    NativeModules.DdSdk.initialize.mockResolvedValue(null);
    (DdRumUserInteractionTracking.startTracking as jest.Mock).mockClear();
    (DdRumResourceTracking.startTracking as jest.Mock).mockClear();
    (DdRumErrorTracking.startTracking as jest.Mock).mockClear();
});

afterAll(() => {
    delete g[STATE_SYMBOL];
    NativeModules.DdSdk.getConstants.mockReset();
    NativeModules.DdSdk.getConstants.mockReturnValue({});
});

describe('DdSdkReactNative remote configuration', () => {
    describe('without remote configuration', () => {
        it('sends the same payload as before on legacy initialization', async () => {
            const configuration = new CoreConfiguration(
                'fake-token',
                'fake-env'
            );
            configuration.rumConfiguration = new RumConfiguration(
                'fake-app-id',
                true,
                true,
                true
            );

            await DdSdkReactNative.initialize(configuration);

            expect(getPayloadForSnapshot()).toMatchInlineSnapshot(`
                {
                  "additionalConfiguration": {
                    "_dd.react_native_version": "${reactNativeVersion}",
                    "_dd.source": "react-native",
                  },
                  "attributeEncoders": [],
                  "batchProcessingLevel": "MEDIUM",
                  "batchSize": "MEDIUM",
                  "clientToken": "fake-token",
                  "configurationForTelemetry": {
                    "initializationType": "LEGACY",
                    "reactNativeVersion": "${reactNativeVersion}",
                    "reactVersion": "18.3.1",
                    "trackErrors": true,
                    "trackInteractions": true,
                    "trackNetworkRequests": true,
                  },
                  "env": "fake-env",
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
                    "trackErrors": true,
                    "trackFetchResources": false,
                    "trackFrustrations": true,
                    "trackInteractions": true,
                    "trackMemoryWarnings": true,
                    "trackNonFatalAnrs": undefined,
                    "trackResources": true,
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
                }
            `);
        });

        it('sends the same payload as before on ASYNC initialization', async () => {
            const idle = mockIdleCallback();
            try {
                const promise = DdSdkReactNative._initializeFromDatadogProvider(
                    createProviderConfiguration(InitializationMode.ASYNC)
                );
                await flushPromises();
                expect(NativeModules.DdSdk.initialize).not.toHaveBeenCalled();

                idle.flushIdleCallbacks();
                await promise;

                expect(getPayloadForSnapshot()).toMatchInlineSnapshot(`
                    {
                      "additionalConfiguration": {
                        "_dd.react_native_version": "${reactNativeVersion}",
                        "_dd.source": "react-native",
                        "custom": "value",
                      },
                      "attributeEncoders": [],
                      "batchProcessingLevel": "MEDIUM",
                      "batchSize": "MEDIUM",
                      "clientToken": "fake-token",
                      "configurationForTelemetry": {
                        "initializationType": "ASYNC",
                        "reactNativeVersion": "${reactNativeVersion}",
                        "reactVersion": "18.3.1",
                        "trackErrors": true,
                        "trackInteractions": true,
                        "trackNetworkRequests": true,
                      },
                      "env": "fake-env",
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
                        "trackErrors": true,
                        "trackFetchResources": false,
                        "trackFrustrations": true,
                        "trackInteractions": true,
                        "trackMemoryWarnings": true,
                        "trackNonFatalAnrs": undefined,
                        "trackResources": true,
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
                    }
                `);
            } finally {
                idle.restore();
            }
        });

        it('sends the same payload as before on FILE initialization', async () => {
            await DdSdkReactNative._initializeFromDatadogProvider(
                createFileBasedConfiguration()
            );

            expect(getPayloadForSnapshot()).toMatchInlineSnapshot(`
                {
                  "additionalConfiguration": {
                    "_dd.react_native_version": "${reactNativeVersion}",
                    "_dd.source": "react-native",
                  },
                  "attributeEncoders": [],
                  "batchProcessingLevel": "MEDIUM",
                  "batchSize": "MEDIUM",
                  "clientToken": "fake-token",
                  "configurationForTelemetry": {
                    "initializationType": "FILE",
                    "reactNativeVersion": "${reactNativeVersion}",
                    "reactVersion": "18.3.1",
                    "trackErrors": true,
                    "trackInteractions": true,
                    "trackNetworkRequests": true,
                  },
                  "env": "fake-env",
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
                    "trackErrors": true,
                    "trackFetchResources": false,
                    "trackFrustrations": true,
                    "trackInteractions": true,
                    "trackMemoryWarnings": true,
                    "trackNonFatalAnrs": undefined,
                    "trackResources": true,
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
                }
            `);
        });

        it('sends the same payload as before on partial initialization', async () => {
            await DdSdkReactNative._enableFeaturesFromDatadogProviderAsync(
                features
            );
            await DdSdkReactNative._initializeFromDatadogProviderWithConfigurationAsync(
                partialConfiguration
            );

            expect(getPayloadForSnapshot()).toMatchInlineSnapshot(`
                {
                  "additionalConfiguration": {
                    "_dd.react_native_version": "${reactNativeVersion}",
                    "_dd.source": "react-native",
                  },
                  "attributeEncoders": [],
                  "batchProcessingLevel": "MEDIUM",
                  "batchSize": "MEDIUM",
                  "clientToken": "fake-token",
                  "configurationForTelemetry": {
                    "initializationType": "PARTIAL",
                    "reactNativeVersion": "${reactNativeVersion}",
                    "reactVersion": "18.3.1",
                    "trackErrors": true,
                    "trackInteractions": true,
                    "trackNetworkRequests": true,
                  },
                  "env": "fake-env",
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
                    "trackErrors": true,
                    "trackFetchResources": false,
                    "trackFrustrations": true,
                    "trackInteractions": true,
                    "trackMemoryWarnings": true,
                    "trackNonFatalAnrs": undefined,
                    "trackResources": true,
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
                }
            `);
        });
    });
    describe('applied key without a stored document', () => {
        it('does not send the applied key without an RC ID', async () => {
            await DdSdkReactNative._initializeFromDatadogProvider(
                createProviderConfiguration()
            );

            expect(getPayload().additionalConfiguration).not.toHaveProperty([
                APPLIED_KEY
            ]);
            expect(getAppliedState()).toBe(false);
        });

        it.each([
            ['no RC ID', {}],
            ['a blank RC ID', { [RC_ID_KEY]: '  ' }]
        ])(
            'removes an applied key set by the caller with %s',
            async (_, rcIdEntry) => {
                const configuration = createProviderConfiguration();
                configuration.additionalConfiguration = {
                    ...configuration.additionalConfiguration,
                    ...rcIdEntry,
                    [APPLIED_KEY]: true
                };

                await DdSdkReactNative._initializeFromDatadogProvider(
                    configuration
                );

                expect(
                    getPayload().additionalConfiguration
                ).not.toHaveProperty([APPLIED_KEY]);
                expect(configuration.additionalConfiguration).toHaveProperty(
                    [APPLIED_KEY],
                    true
                );
            }
        );

        it('sends applied false with an RC ID and no stored document', async () => {
            await DdSdkReactNative._initializeFromDatadogProvider(
                withRcId(createProviderConfiguration())
            );

            expect(getPayload().additionalConfiguration).toMatchObject({
                [RC_ID_KEY]: 'rc-id',
                [APPLIED_KEY]: false
            });
            expect(getAppliedState()).toBe(false);
        });

        it('ignores an applied key read from the JSON configuration file', async () => {
            const configuration = new FileBasedConfiguration({
                configuration: {
                    clientToken: 'fake-token',
                    env: 'fake-env',
                    trackingConsent: 'granted',
                    rumConfiguration: { applicationId: 'fake-app-id' },
                    additionalConfiguration: {
                        [RC_ID_KEY]: 'rc-id',
                        [APPLIED_KEY]: true
                    }
                }
            });

            await DdSdkReactNative._initializeFromDatadogProvider(
                configuration
            );

            expect(getPayload().additionalConfiguration).toMatchObject({
                [RC_ID_KEY]: 'rc-id',
                [APPLIED_KEY]: false
            });
            expect(getAppliedState()).toBe(false);
        });

        it('ignores an applied key set in the in-code additional configuration', async () => {
            const configuration = withRcId(createProviderConfiguration());
            configuration.additionalConfiguration = {
                ...configuration.additionalConfiguration,
                [APPLIED_KEY]: true
            };

            await DdSdkReactNative._initializeFromDatadogProvider(
                configuration
            );

            expect(getPayload().additionalConfiguration).toMatchObject({
                [RC_ID_KEY]: 'rc-id',
                [APPLIED_KEY]: false
            });
            expect(getAppliedState()).toBe(false);
        });

        it('sends applied false when getConstants throws', async () => {
            NativeModules.DdSdk.getConstants.mockImplementation(() => {
                throw new Error('native error');
            });

            await DdSdkReactNative._initializeFromDatadogProvider(
                withRcId(createProviderConfiguration())
            );

            expect(getPayload().rumConfiguration?.trackResources).toBe(true);
            expect(getPayload().additionalConfiguration).toMatchObject({
                [APPLIED_KEY]: false
            });
        });

        it('does not mutate the configuration of the caller', async () => {
            const configuration = createProviderConfiguration();
            configuration.rumConfiguration = new RumConfiguration(
                'fake-app-id',
                true,
                true,
                true,
                { longTaskThresholdMs: 5, nativeLongTaskThresholdMs: 5 }
            );

            await DdSdkReactNative._initializeFromDatadogProvider(
                configuration
            );

            expect(configuration.additionalConfiguration).toEqual({
                custom: 'value'
            });
            expect(configuration.rumConfiguration.longTaskThresholdMs).toBe(5);
            expect(
                configuration.rumConfiguration.nativeLongTaskThresholdMs
            ).toBe(5);
            expect(getPayload().rumConfiguration?.longTaskThresholdMs).toBe(
                100
            );
            expect(
                getPayload().rumConfiguration?.nativeLongTaskThresholdMs
            ).toBe(100);
            expect(getPayload().rumConfiguration).toBeInstanceOf(
                RumConfiguration
            );
        });
    });

    describe('with a matching stored document', () => {
        beforeEach(() => {
            setSnapshot(remoteSnapshot);
        });

        it('applies it on SYNC initialization', async () => {
            const configuration = withRcId(createProviderConfiguration());

            await DdSdkReactNative._initializeFromDatadogProvider(
                configuration
            );

            expect(DdRumResourceTracking.startTracking).not.toHaveBeenCalled();
            expect(
                DdRumUserInteractionTracking.startTracking
            ).toHaveBeenCalled();
            const payload = getPayload();
            expect(payload.rumConfiguration?.trackResources).toBe(false);
            expect(payload.rumConfiguration?.telemetrySampleRate).toBe(100);
            expect(payload.configurationForTelemetry.trackNetworkRequests).toBe(
                false
            );
            expect(payload.additionalConfiguration).toMatchObject({
                [APPLIED_KEY]: true
            });
            expect(getAppliedState()).toBe(true);
            expect(configuration.rumConfiguration?.trackResources).toBe(true);
            expect(configuration.additionalConfiguration).toEqual({
                custom: 'value',
                [RC_ID_KEY]: 'rc-id'
            });
        });

        it('matches site aliases', async () => {
            setSnapshot({ ...remoteSnapshot, site: 'eu1' });
            const configuration = withRcId(createProviderConfiguration());
            configuration.site = 'EU';

            await DdSdkReactNative._initializeFromDatadogProvider(
                configuration
            );

            expect(getPayload().rumConfiguration?.trackResources).toBe(false);
            expect(getAppliedState()).toBe(true);
        });

        it('applies it on ASYNC initialization', async () => {
            const idle = mockIdleCallback();
            try {
                const promise = DdSdkReactNative._initializeFromDatadogProvider(
                    withRcId(
                        createProviderConfiguration(InitializationMode.ASYNC)
                    )
                );
                await flushPromises();
                expect(
                    DdRumResourceTracking.startTracking
                ).not.toHaveBeenCalled();
                expect(NativeModules.DdSdk.initialize).not.toHaveBeenCalled();
                expect(getAppliedState()).toBeNull();

                idle.flushIdleCallbacks();
                await promise;

                expect(getPayload().rumConfiguration?.trackResources).toBe(
                    false
                );
                expect(getPayload().additionalConfiguration).toMatchObject({
                    [APPLIED_KEY]: true
                });
                expect(getAppliedState()).toBe(true);
            } finally {
                idle.restore();
            }
        });

        it('applies it on FILE initialization without mutating the configuration', async () => {
            const configuration = withRcId(createFileBasedConfiguration());
            const rumConfiguration = configuration.rumConfiguration;

            await DdSdkReactNative._initializeFromDatadogProvider(
                configuration
            );

            expect(DdRumResourceTracking.startTracking).not.toHaveBeenCalled();
            expect(getPayload().rumConfiguration?.trackResources).toBe(false);
            expect(
                getPayload().configurationForTelemetry.initializationType
            ).toBe('FILE');
            expect(getAppliedState()).toBe(true);
            expect(configuration).toBeInstanceOf(FileBasedConfiguration);
            expect(configuration.rumConfiguration).toBe(rumConfiguration);
            expect(rumConfiguration?.trackResources).toBe(true);
            expect(configuration.additionalConfiguration).toEqual({
                [RC_ID_KEY]: 'rc-id'
            });
        });

        it('applies it on legacy initialization', async () => {
            const configuration = withRcId(
                new CoreConfiguration('fake-token', 'fake-env')
            );
            configuration.rumConfiguration = new RumConfiguration(
                'fake-app-id',
                true,
                true,
                true
            );

            await DdSdkReactNative.initialize(configuration);

            expect(DdRumResourceTracking.startTracking).not.toHaveBeenCalled();
            expect(getPayload().rumConfiguration?.trackResources).toBe(false);
            expect(getAppliedState()).toBe(true);
        });

        it('applies a remote long task threshold before adapting it', async () => {
            setSnapshot({ ...remoteSnapshot, rum: { longTaskThresholdMs: 0 } });
            const configuration = withRcId(createProviderConfiguration());
            configuration.rumConfiguration = new RumConfiguration(
                'fake-app-id',
                true,
                true,
                true,
                { longTaskThresholdMs: 500 }
            );

            await DdSdkReactNative._initializeFromDatadogProvider(
                configuration
            );

            expect(getPayload().rumConfiguration?.longTaskThresholdMs).toBe(0);
            expect(configuration.rumConfiguration?.longTaskThresholdMs).toBe(
                500
            );
        });

        it('does not change the applied state when the SDK is already initialized', async () => {
            await DdSdkReactNative._initializeFromDatadogProvider(
                withRcId(createProviderConfiguration())
            );
            expect(getAppliedState()).toBe(true);

            await DdSdkReactNative.initialize(
                withRcId(createProviderConfiguration(), 'other-id')
            );

            expect(NativeModules.DdSdk.initialize).toHaveBeenCalledTimes(1);
            expect(getAppliedState()).toBe(true);
        });

        it('does not set the applied state when the native initialization fails', async () => {
            NativeModules.DdSdk.initialize.mockRejectedValue(
                new Error('native error')
            );

            await expect(
                DdSdkReactNative._initializeFromDatadogProvider(
                    withRcId(createProviderConfiguration())
                )
            ).rejects.toThrow('native error');

            expect(getAppliedState()).toBeNull();
        });
    });

    describe('with a stored document that does not match', () => {
        it.each([
            ['RC ID', 'other-id', 'US1'],
            ['site', 'rc-id', 'EU']
        ])(
            'uses the in-code values with a different %s',
            async (_, rcId, site) => {
                setSnapshot(remoteSnapshot);
                const configuration = withRcId(
                    createProviderConfiguration(),
                    rcId
                );
                configuration.site = site;

                await DdSdkReactNative._initializeFromDatadogProvider(
                    configuration
                );

                expect(DdRumResourceTracking.startTracking).toHaveBeenCalled();
                expect(getPayload().rumConfiguration?.trackResources).toBe(
                    true
                );
                expect(getPayload().additionalConfiguration).toMatchObject({
                    [APPLIED_KEY]: false
                });
                expect(getAppliedState()).toBe(false);
            }
        );
    });

    describe('with nativeApplied', () => {
        it('reuses nativeApplied: true', async () => {
            setSnapshot({ ...remoteSnapshot, nativeApplied: true });

            await DdSdkReactNative._initializeFromDatadogProvider(
                withRcId(createFileBasedConfiguration(), 'other-id')
            );

            expect(getPayload().rumConfiguration?.trackResources).toBe(false);
            expect(getPayload().additionalConfiguration).toMatchObject({
                [APPLIED_KEY]: true
            });
            expect(getAppliedState()).toBe(true);
        });

        it('reuses nativeApplied: false', async () => {
            setSnapshot({ ...remoteSnapshot, nativeApplied: false });

            await DdSdkReactNative._initializeFromDatadogProvider(
                withRcId(createFileBasedConfiguration())
            );

            expect(getPayload().rumConfiguration?.trackResources).toBe(true);
            expect(getAppliedState()).toBe(false);
        });
    });

    describe('partial initialization', () => {
        beforeEach(() => {
            setSnapshot(remoteSnapshot);
        });

        it('applies the stored document at mount and when it matches at initialization', async () => {
            await DdSdkReactNative._enableFeaturesFromDatadogProviderAsync(
                features
            );

            expect(DdRumResourceTracking.startTracking).not.toHaveBeenCalled();
            expect(DdSdkReactNative['features']).toBe(features);
            expect(features.rumConfiguration.trackResources).toBe(true);
            expect(getAppliedState()).toBeNull();

            await DdSdkReactNative._initializeFromDatadogProviderWithConfigurationAsync(
                withRcId({ ...partialConfiguration })
            );

            expect(getPayload().rumConfiguration?.trackResources).toBe(false);
            expect(getPayload().additionalConfiguration).toMatchObject({
                [APPLIED_KEY]: true
            });
            expect(getAppliedState()).toBe(true);
        });

        it('sends the in-code values when the stored document does not match', async () => {
            await DdSdkReactNative._enableFeaturesFromDatadogProviderAsync(
                features
            );
            expect(DdRumResourceTracking.startTracking).not.toHaveBeenCalled();

            await DdSdkReactNative._initializeFromDatadogProviderWithConfigurationAsync(
                withRcId({ ...partialConfiguration }, 'other-id')
            );

            expect(getPayload().rumConfiguration?.trackResources).toBe(true);
            expect(getPayload().additionalConfiguration).toMatchObject({
                [APPLIED_KEY]: false
            });
            expect(getAppliedState()).toBe(false);
        });

        it('sends the in-code values once the RC ID was removed', async () => {
            await DdSdkReactNative._enableFeaturesFromDatadogProviderAsync(
                features
            );
            expect(DdRumResourceTracking.startTracking).not.toHaveBeenCalled();

            await DdSdkReactNative._initializeFromDatadogProviderWithConfigurationAsync(
                { ...partialConfiguration }
            );

            expect(getPayload().rumConfiguration?.trackResources).toBe(true);
            expect(getPayload().additionalConfiguration).not.toHaveProperty([
                APPLIED_KEY
            ]);
            expect(getAppliedState()).toBe(false);
        });
    });
});
