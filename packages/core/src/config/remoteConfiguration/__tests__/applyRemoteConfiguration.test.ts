/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { InternalLog } from '../../../InternalLog';
import { DatadogProviderConfiguration } from '../../DatadogProviderConfiguration';
import { FileBasedConfiguration } from '../../FileBasedConfiguration';
import { CoreConfiguration } from '../../features/CoreConfiguration';
import { RumConfiguration } from '../../features/RumConfiguration';
import { TrackingConsent, VitalsUpdateFrequency } from '../../types';
import {
    applyRemoteConfiguration,
    matchesConfiguration
} from '../applyRemoteConfiguration';
import type { NormalizedSite, RemoteConfigurationValues } from '../types';

const errorEventMapper = () => null;

const IN_CODE_RUM_VALUES = {
    telemetrySampleRate: 20,
    trackInteractions: true,
    trackResources: true,
    trackErrors: true,
    trackFrustrations: true,
    trackBackgroundEvents: false,
    nativeCrashReportEnabled: true,
    trackNonFatalAnrs: true,
    trackWatchdogTerminations: false,
    trackMemoryWarnings: true,
    longTaskThresholdMs: 100,
    nativeLongTaskThresholdMs: 200,
    appHangThreshold: 0.25,
    vitalsUpdateFrequency: VitalsUpdateFrequency.AVERAGE
};

const createConfiguration = () =>
    new DatadogProviderConfiguration(
        'fake-token',
        'fake-env',
        TrackingConsent.GRANTED,
        {
            site: 'EU',
            additionalConfiguration: { custom: 'value' },
            rumConfiguration: {
                applicationId: 'fake-app-id',
                errorEventMapper,
                ...IN_CODE_RUM_VALUES
            }
        }
    );

const createSnapshot = (
    overrides: Partial<RemoteConfigurationValues> = {}
): RemoteConfigurationValues => ({
    id: 'rc-id',
    site: 'eu1',
    nativeApplied: null,
    ...overrides
});

describe('matchesConfiguration', () => {
    it.each([
        ['us1', 'US1'],
        ['us1', 'US'],
        ['us1', 'us1'],
        ['us1', undefined],
        ['us1', 'staging'],
        ['eu1', 'EU'],
        ['eu1', 'EU1'],
        ['us1_fed', 'GOV'],
        ['us1_fed', 'US1_FED'],
        ['us3', 'US3'],
        ['us5', 'US5'],
        ['ap1', 'AP1'],
        ['ap2', 'AP2'],
        ['uk1', 'UK1'],
        ['us2_fed', 'US2_FED']
    ])(
        'matches a %s snapshot with the configured site %p',
        (snapshotSite, site) => {
            const snapshot = createSnapshot({
                site: snapshotSite as NormalizedSite
            });

            expect(matchesConfiguration(snapshot, 'rc-id', site)).toBe(true);
        }
    );

    it.each([
        ['a different id', 'other-id', 'EU'],
        ['a different site', 'rc-id', 'US1'],
        ['no id', undefined, 'EU'],
        ['an empty id', '', 'EU'],
        ['a non-string id', 42, 'EU']
    ])('does not match with %s', (_, rcId, site) => {
        expect(matchesConfiguration(createSnapshot(), rcId, site)).toBe(false);
    });

    it('never matches a blank id', () => {
        const snapshot = createSnapshot({ id: ' \t\n' });

        expect(matchesConfiguration(snapshot, ' \t\n', 'EU')).toBe(false);
    });

    it('matches the id without trimming it', () => {
        const snapshot = createSnapshot({ id: ' rc-id ' });

        expect(matchesConfiguration(snapshot, ' rc-id ', 'EU')).toBe(true);
        expect(matchesConfiguration(snapshot, 'rc-id', 'EU')).toBe(false);
    });

    it('never matches a snapshot with a site that is not normalized', () => {
        const snapshot = createSnapshot({ site: 'us6' as NormalizedSite });

        expect(matchesConfiguration(snapshot, 'rc-id', 'us6')).toBe(false);
    });
});

describe('applyRemoteConfiguration', () => {
    it('returns the same object when there is no snapshot', () => {
        const configuration = createConfiguration();
        const plain = { rumConfiguration: { trackResources: true } };

        expect(applyRemoteConfiguration(configuration, null)).toBe(
            configuration
        );
        expect(applyRemoteConfiguration(plain, null)).toBe(plain);
    });

    it('keeps the classes and the untouched fields of the configuration', () => {
        const configuration = createConfiguration();

        const merged = applyRemoteConfiguration(
            configuration,
            createSnapshot({ rum: { trackResources: false } })
        );

        expect(merged).not.toBe(configuration);
        expect(merged).toBeInstanceOf(DatadogProviderConfiguration);
        expect(merged).toBeInstanceOf(CoreConfiguration);
        expect(merged.rumConfiguration).not.toBe(
            configuration.rumConfiguration
        );
        expect(merged.rumConfiguration).toBeInstanceOf(RumConfiguration);
        expect(merged.clientToken).toBe('fake-token');
        expect(merged.env).toBe('fake-env');
        expect(merged.site).toBe('EU');
        expect(merged.initializationMode).toBe(
            configuration.initializationMode
        );
        expect(merged.attributeEncoders).toBe(configuration.attributeEncoders);
        expect(merged.rumConfiguration?.applicationId).toBe('fake-app-id');
        expect(merged.rumConfiguration?.errorEventMapper).toBe(
            errorEventMapper
        );
        expect(merged.rumConfiguration?.firstPartyHosts).toBe(
            configuration.rumConfiguration?.firstPartyHosts
        );
    });

    it('keeps FileBasedConfiguration instances', () => {
        const configuration = new FileBasedConfiguration({
            configuration: {
                clientToken: 'fake-token',
                env: 'fake-env',
                trackingConsent: 'granted',
                rumConfiguration: {
                    applicationId: 'fake-app-id',
                    trackResources: true
                }
            }
        });

        const merged = applyRemoteConfiguration(
            configuration,
            createSnapshot({ rum: { trackResources: false } })
        );

        expect(merged).toBeInstanceOf(FileBasedConfiguration);
        expect(merged.rumConfiguration).toBeInstanceOf(RumConfiguration);
        expect(merged.rumConfiguration?.trackResources).toBe(false);
        expect(configuration.rumConfiguration?.trackResources).toBe(true);
    });

    it.each([
        ['telemetrySampleRate', 100],
        ['telemetrySampleRate', 0],
        ['trackInteractions', false],
        ['trackResources', false],
        ['trackErrors', false],
        ['trackFrustrations', false],
        ['trackBackgroundEvents', true],
        ['nativeCrashReportEnabled', false],
        ['trackNonFatalAnrs', false],
        ['trackWatchdogTerminations', true],
        ['trackMemoryWarnings', false],
        ['longTaskThresholdMs', 0],
        ['nativeLongTaskThresholdMs', 0],
        ['appHangThreshold', 2],
        ['vitalsUpdateFrequency', 'RARE']
    ])('overrides only %s with %p', (key, value) => {
        const configuration = createConfiguration();

        const merged = applyRemoteConfiguration(
            configuration,
            createSnapshot({ rum: { [key]: value } })
        );

        expect(merged.rumConfiguration).toEqual(
            Object.assign(
                Object.create(RumConfiguration.prototype),
                configuration.rumConfiguration,
                { [key]: value }
            )
        );
    });

    it.each([
        ['a key that is not allowed', { applicationId: 'other-app-id' }],
        ['a key that is not allowed', { sessionSampleRate: 0 }],
        ['an unknown key', { foo: 'bar' }],
        ['a wrong boolean type', { trackResources: 'false' }],
        ['a wrong number type', { telemetrySampleRate: '10' }],
        ['an unknown vitals frequency', { vitalsUpdateFrequency: 'SOMETIMES' }]
    ])('ignores %s', (_, rum) => {
        const configuration = createConfiguration();

        const merged = applyRemoteConfiguration(
            configuration,
            createSnapshot({ rum: rum as any })
        );

        expect(merged.rumConfiguration).toEqual(configuration.rumConfiguration);
    });

    it('ignores inherited keys', () => {
        const configuration = createConfiguration();
        const rum = Object.create({ trackResources: false });

        const merged = applyRemoteConfiguration(
            configuration,
            createSnapshot({ rum })
        );

        expect(merged.rumConfiguration?.trackResources).toBe(true);
    });

    it('does not mutate the input', () => {
        const configuration = createConfiguration();
        const before = JSON.parse(JSON.stringify(configuration));
        const rumConfiguration = configuration.rumConfiguration;
        const additionalConfiguration = configuration.additionalConfiguration;

        const merged = applyRemoteConfiguration(
            configuration,
            createSnapshot({
                rum: { trackResources: false, telemetrySampleRate: 100 }
            })
        );
        (merged.additionalConfiguration as Record<
            string,
            unknown
        >).added = true;

        expect(JSON.parse(JSON.stringify(configuration))).toEqual(before);
        expect(configuration.rumConfiguration).toBe(rumConfiguration);
        expect(configuration.additionalConfiguration).toBe(
            additionalConfiguration
        );
        expect(merged.additionalConfiguration).not.toBe(
            additionalConfiguration
        );
        expect(merged.additionalConfiguration).toEqual({
            custom: 'value',
            added: true
        });
    });

    it('does not create a RUM or an additional configuration', () => {
        const configuration = new CoreConfiguration(
            'fake-token',
            'fake-env',
            TrackingConsent.GRANTED
        );
        configuration.additionalConfiguration = undefined;

        const merged = applyRemoteConfiguration(
            configuration,
            createSnapshot({ rum: { trackResources: false } })
        );

        expect(merged.rumConfiguration).toBeUndefined();
        expect(merged.additionalConfiguration).toBeUndefined();
    });

    it('does not apply Session Replay values', () => {
        const configuration = createConfiguration();

        const merged = applyRemoteConfiguration(
            configuration,
            createSnapshot({ sessionReplay: { replaySampleRate: 0 } })
        );

        expect(merged).not.toBe(configuration);
        expect(merged).toEqual(configuration);
    });

    it('merges plain objects', () => {
        const features = {
            rumConfiguration: { trackInteractions: true, trackResources: true },
            logsConfiguration: {}
        };

        const merged = applyRemoteConfiguration(
            features,
            createSnapshot({ rum: { trackResources: false } })
        );

        expect(merged).toEqual({
            rumConfiguration: {
                trackInteractions: true,
                trackResources: false
            },
            logsConfiguration: {}
        });
        expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
        expect(features.rumConfiguration.trackResources).toBe(true);
    });

    it('returns the same object and does not throw when the merge fails', () => {
        const configuration = createConfiguration();
        const rum = {};
        Object.defineProperty(rum, 'trackResources', {
            enumerable: true,
            get: () => {
                throw new Error('failure');
            }
        });

        expect(
            applyRemoteConfiguration(configuration, createSnapshot({ rum }))
        ).toBe(configuration);

        jest.spyOn(InternalLog, 'log').mockImplementation(() => {
            throw new Error('log failure');
        });
        expect(
            applyRemoteConfiguration(configuration, createSnapshot({ rum }))
        ).toBe(configuration);
        jest.restoreAllMocks();
    });
});
