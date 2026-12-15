/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { NativeModules } from 'react-native';

import { CoreConfiguration } from '../../features/CoreConfiguration';
import { RumConfiguration } from '../../features/RumConfiguration';
import {
    getRemoteConfigurationId,
    resolveRemoteConfiguration
} from '../resolveRemoteConfiguration';

const STATE_SYMBOL = Symbol.for('com.datadog.reactnative.remoteConfiguration');
const g = (globalThis as unknown) as Record<PropertyKey, unknown>;
const getConstantsMock = NativeModules.DdSdk.getConstants as jest.Mock;

const setSnapshot = (snapshot: unknown) => {
    getConstantsMock.mockReturnValue({
        remoteConfiguration: JSON.stringify(snapshot)
    });
};

const createConfiguration = (rcId?: unknown, site = 'EU') => {
    const configuration = new CoreConfiguration('fake-token', 'fake-env');
    configuration.site = site;
    configuration.rumConfiguration = new RumConfiguration(
        'fake-app-id',
        true,
        true,
        true
    );
    configuration.additionalConfiguration =
        rcId === undefined ? {} : { '_dd.remote_configuration_id': rcId };
    return configuration;
};

const snapshot = {
    id: 'rc-id',
    site: 'eu1',
    nativeApplied: null,
    rum: { trackResources: false }
};

describe('getRemoteConfigurationId', () => {
    it('returns the configured RC ID', () => {
        expect(getRemoteConfigurationId(createConfiguration('rc-id'))).toBe(
            'rc-id'
        );
    });

    it.each(['', '  ', 42, null])('ignores the RC ID %p', rcId => {
        expect(
            getRemoteConfigurationId(createConfiguration(rcId))
        ).toBeUndefined();
    });

    it('returns undefined without an additional configuration', () => {
        expect(getRemoteConfigurationId({})).toBeUndefined();
        expect(
            getRemoteConfigurationId({ additionalConfiguration: undefined })
        ).toBeUndefined();
    });
});

describe('resolveRemoteConfiguration', () => {
    beforeEach(() => {
        delete g[STATE_SYMBOL];
        getConstantsMock.mockReset();
        getConstantsMock.mockReturnValue({});
    });

    afterAll(() => {
        delete g[STATE_SYMBOL];
        getConstantsMock.mockReset();
        getConstantsMock.mockReturnValue({});
    });

    it('returns the same configuration without a snapshot', () => {
        const configuration = createConfiguration('rc-id');

        const result = resolveRemoteConfiguration(configuration);

        expect(result.configuration).toBe(configuration);
        expect(result.applied).toBe(false);
    });

    it('applies a snapshot that matches the RC ID and the site', () => {
        setSnapshot(snapshot);
        const configuration = createConfiguration('rc-id', 'EU');

        const result = resolveRemoteConfiguration(configuration);

        expect(result.applied).toBe(true);
        expect(result.configuration).not.toBe(configuration);
        expect(result.configuration.rumConfiguration?.trackResources).toBe(
            false
        );
        expect(configuration.rumConfiguration?.trackResources).toBe(true);
    });

    it.each([
        ['RC ID', 'other-id', 'EU'],
        ['site', 'rc-id', 'US1'],
        ['missing RC ID', undefined, 'EU']
    ])('does not apply a snapshot with a different %s', (_, rcId, site) => {
        setSnapshot(snapshot);
        const configuration = createConfiguration(rcId, site);

        const result = resolveRemoteConfiguration(configuration);

        expect(result.configuration).toBe(configuration);
        expect(result.applied).toBe(false);
    });

    it('reuses nativeApplied: true without matching', () => {
        setSnapshot({ ...snapshot, nativeApplied: true });
        const configuration = createConfiguration('other-id', 'US1');

        const result = resolveRemoteConfiguration(configuration);

        expect(result.applied).toBe(true);
        expect(result.configuration.rumConfiguration?.trackResources).toBe(
            false
        );
    });

    it('reuses nativeApplied: false without matching', () => {
        setSnapshot({ ...snapshot, nativeApplied: false });
        const configuration = createConfiguration('rc-id', 'EU');

        const result = resolveRemoteConfiguration(configuration);

        expect(result.configuration).toBe(configuration);
        expect(result.applied).toBe(false);
    });

    it('does not report a failed merge as applied', () => {
        setSnapshot(snapshot);
        const configuration = createConfiguration('rc-id', 'EU');
        Object.defineProperty(configuration, 'rumConfiguration', {
            enumerable: true,
            get: () => {
                throw new Error('failure');
            }
        });

        const result = resolveRemoteConfiguration(configuration);

        expect(result.configuration).toBe(configuration);
        expect(result.applied).toBe(false);
    });

    it('does not apply when getConstants throws', () => {
        getConstantsMock.mockImplementation(() => {
            throw new Error('native error');
        });
        const configuration = createConfiguration('rc-id', 'EU');

        const result = resolveRemoteConfiguration(configuration);

        expect(result.configuration).toBe(configuration);
        expect(result.applied).toBe(false);
    });
});
