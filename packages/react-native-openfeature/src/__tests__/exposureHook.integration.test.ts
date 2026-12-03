/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { encodePrecomputedFlagKey } from '@datadog/flagging-core/rules-based';
import { TrackingConsent } from '@datadog/mobile-react-native';
import { OpenFeature } from '@openfeature/web-sdk';

import { withTrackingConsent } from '../../../core/src/sdk/trackingConsent';
import { getNativeDdFlags } from '../../../core/src/specs/NativeDdFlags';
import {
    DatadogOpenFeatureProvider,
    createDatadogExposureHook,
    createDatadogExposureLoggingHook,
    createDatadogEvaluationLoggingHook
} from '../index';
import type { ExposureEvaluation } from '../index';
import { DatadogCoreProvider } from '../rules-based';

import {
    matchingContext,
    precomputedConfiguration,
    rulesConfiguration
} from './__utils__/coreConfiguration';

jest.mock('../../../core/src/specs/NativeDdFlags', () => ({
    getNativeDdFlags: jest.fn().mockReturnValue({
        setEvaluationContext: jest.fn(),
        trackEvaluation: jest.fn().mockResolvedValue(undefined),
        trackExposure: jest.fn().mockResolvedValue(undefined),
        trackProtectedEvaluation: jest.fn().mockResolvedValue(undefined)
    })
}));

const flagsModule = getNativeDdFlags();
if (!flagsModule) {
    throw new Error('Native flags test double is required');
}
const native = jest.mocked(flagsModule);
const consent = (value: TrackingConsent) =>
    withTrackingConsent(value, async () => {});
const features = [
    { key: 'group', value: '2026', destinations: ['HOOK', 'EXPOSURE'] },
    { key: 'cohort', value: false, destinations: ['HOOK', 'EVALUATION'] },
    { key: 'weight', value: 2.5, destinations: ['EVALUATION'] }
];
const key = 'boolean-flag';
function configuration(serialId: string | number) {
    const config = precomputedConfiguration();
    config.precomputed.context = undefined;
    Object.assign(config.precomputed.response.data.attributes.flags[key], {
        features,
        serialId
    });
    return config;
}

function standalone(serialId: string | number) {
    const provider = new DatadogCoreProvider();
    provider.setConfiguration(configuration(serialId));
    return provider;
}
afterEach(async () => {
    await OpenFeature.clearProviders();
    await OpenFeature.clearContext();
    jest.clearAllMocks();
});

it('keeps standalone replay independent of completion, consent and hook admission', async () => {
    const cb = jest.fn();
    const hook = createDatadogExposureHook(cb);
    const exposure = createDatadogExposureLoggingHook({
        clientName: 'warehouse'
    });
    const counts = createDatadogEvaluationLoggingHook({
        clientName: 'warehouse'
    });
    const provider = standalone(0);
    await OpenFeature.setProviderAndWait('warehouse', provider, {});
    const client = OpenFeature.getClient('warehouse');
    client.addHooks(...hook.hooks);
    await consent(TrackingConsent.GRANTED);
    expect(client.getBooleanValue(key, false)).toBe(true);
    expect(cb.mock.calls[0][0]).toMatchObject({
        shouldSend: true,
        features: { group: '2026', cohort: false }
    });
    expect(native.trackExposure).not.toHaveBeenCalled();
    expect(native.trackProtectedEvaluation).not.toHaveBeenCalled();

    await exposure.initialize();
    await counts.initialize();
    client.addHooks(...exposure.hooks, ...counts.hooks);
    const wide = configuration('9007199254740993');
    provider.setConfiguration(wide);
    await consent(TrackingConsent.PENDING);
    client.getBooleanValue(key, false);
    await consent(TrackingConsent.NOT_GRANTED);
    client.getBooleanValue(key, false);
    expect(cb).toHaveBeenCalledTimes(1);
    await consent(TrackingConsent.GRANTED);
    const result = client.getBooleanDetails(key, false);
    expect(cb.mock.calls[1][0]).toMatchObject({
        isExposure: true,
        isCacheHit: false,
        shouldSend: true
    });
    expect(result.flagMetadata).not.toHaveProperty('features');
    client.getBooleanValue(key, false);
    expect(cb.mock.calls[2][0]).toMatchObject({
        isExposure: true,
        isCacheHit: true,
        shouldSend: false
    });
    expect(native.trackExposure).toHaveBeenCalledTimes(4);
    expect(native.trackProtectedEvaluation).toHaveBeenCalledTimes(4);
    for (const op of [native.trackExposure, native.trackProtectedEvaluation]) {
        expect(op.mock.calls[0].slice(0, 3)).toEqual([
            'warehouse',
            key,
            {
                allocationKey: 'allocation',
                variationKey: 'on',
                doLog: true,
                serialId: '9007199254740993',
                features
            }
        ]);
    }
    expect(native.trackProtectedEvaluation.mock.calls[0][7]).toBeNull();
    await OpenFeature.setContext('warehouse', { targetingKey: '' });
    provider.setConfiguration({
        precomputed: { ...wide.precomputed, context: { targetingKey: '' } }
    });
    client.getBooleanValue(key, false);
    expect(cb.mock.calls[3][0]).toMatchObject({
        targetingKey: '',
        shouldSend: true
    });
    expect(native.trackProtectedEvaluation.mock.calls[4][7]).toBe('');
    client.getBooleanValue('missing', false);
    expect(cb.mock.calls[4][0]).toMatchObject({
        isExposure: false,
        shouldSend: false,
        features: {}
    });
    expect(native.trackProtectedEvaluation.mock.calls[5][2]).toBeNull();
    expect(native.trackExposure).toHaveBeenCalledTimes(5);
});

it('replays all destinations from a precomputed assignment with an encoded flag key', async () => {
    const provider = new DatadogCoreProvider();
    const config = configuration(0);
    const attributes = config.precomputed.response.data.attributes;
    const obfuscation = {
        scheme: 'flag-key-sha256-v1',
        salt: '00112233445566778899aabbccddeeff'
    } as const;
    const encoded = encodePrecomputedFlagKey(key, obfuscation);
    if (!('key' in encoded)) {
        throw new Error(encoded.error);
    }
    Object.assign(attributes, {
        obfuscated: true,
        obfuscation,
        flags: { [encoded.key]: attributes.flags[key] }
    });
    provider.setConfiguration(config);
    await OpenFeature.setProviderAndWait('encoded', provider, {});
    const client = OpenFeature.getClient('encoded');
    const counts = createDatadogEvaluationLoggingHook();
    await counts.initialize();
    client.addHooks(...counts.hooks);
    expect(client.getBooleanValue(key, false)).toBe(true);
    expect(native.trackProtectedEvaluation.mock.calls[0][2]).toMatchObject({
        serialId: '0',
        features
    });
});

it('admits only completed, loggable assignments with nonblank identities', async () => {
    const cb = jest.fn();
    const provider = standalone(0);
    await OpenFeature.setProviderAndWait('identity', provider, {});
    const client = OpenFeature.getClient('identity');
    client.addHooks(...createDatadogExposureHook(cb).hooks);
    await consent(TrackingConsent.GRANTED);
    client.getBooleanDetails(key, false, {
        hooks: [
            {
                after() {
                    throw new Error('after');
                }
            }
        ]
    });
    expect(cb.mock.calls[0][0]).toMatchObject({
        isExposure: false,
        shouldSend: false
    });
    for (const [allocationKey, variationKey, doLog, expected] of [
        [' ', 'on', true, false],
        ['allocation', ' ', true, false],
        ['allocation', 'on', false, false],
        ['allocation', 'on', true, true],
        ['allocation', 'off', true, true],
        ['allocation', 'off', true, false]
    ] as const) {
        const config = configuration(0);
        Object.assign(config.precomputed.response.data.attributes.flags[key], {
            allocationKey,
            variationKey,
            doLog
        });
        provider.setConfiguration(config);
        client.getBooleanValue(key, false);
        expect(cb).toHaveBeenLastCalledWith(
            expect.objectContaining({ shouldSend: expected })
        );
    }
});

it('takes only HOOK features and serial ID from the winning rules evaluation', async () => {
    const config = rulesConfiguration();
    const split =
        config.rules.response.flags['test-flag'].allocations[0].splits[0];
    split.serialId = 0;
    split.features = [
        {
            $typeName: 'datadog.ffe.flagging.ufc.v1.Feature',
            key: 'group',
            value: { case: 'stringValue', value: '2026' },
            destinations: ['HOOK', 'EXPOSURE']
        },
        {
            $typeName: 'datadog.ffe.flagging.ufc.v1.Feature',
            key: 'count',
            value: { case: 'boolValue', value: false },
            destinations: ['EVALUATION']
        }
    ];
    const provider = new DatadogCoreProvider();
    provider.setConfiguration(config);
    await OpenFeature.setProviderAndWait('rules', provider, matchingContext);
    await consent(TrackingConsent.GRANTED);
    const cb = jest.fn();
    const logging = createDatadogExposureLoggingHook();
    const counts = createDatadogEvaluationLoggingHook();
    await logging.initialize();
    await counts.initialize();
    const client = OpenFeature.getClient('rules');
    client.addHooks(
        ...createDatadogExposureHook(cb).hooks,
        ...logging.hooks,
        ...counts.hooks
    );
    const result = client.getBooleanDetails('test-flag', false);
    expect(result.flagMetadata.__dd_split_serial_id).toBe(0);
    expect(cb.mock.calls[0][0].features).toEqual({ group: '2026' });
    for (const op of [native.trackExposure, native.trackProtectedEvaluation]) {
        expect(op.mock.calls[0][2]).toMatchObject({
            serialId: '0',
            features: [{ key: 'group', value: '2026', destinations: ['HOOK'] }]
        });
    }
});

it('uses the native snapshot for named clients and keeps callback failures inside the hook', async () => {
    const cb = jest.fn<void, [ExposureEvaluation]>(() => {
        throw new Error('callback');
    });
    const warn = jest.fn();
    const debug = jest.fn();
    const logger = { warn, debug, info: jest.fn(), error: jest.fn() };
    const hook = createDatadogExposureHook(cb);
    native.setEvaluationContext.mockResolvedValue({
        [key]: {
            key,
            value: true,
            allocationKey: 'alloc',
            variationKey: 'on',
            variationType: 'boolean',
            variationValue: 'true',
            doLog: true,
            reason: 'STATIC',
            extraLogging: {},
            serialId: '0',
            features
        }
    });
    await consent(TrackingConsent.GRANTED);
    const read = async (name: string) => {
        await OpenFeature.setProviderAndWait(
            name,
            new DatadogOpenFeatureProvider({ clientName: name }),
            { targetingKey: 'user' }
        );
        const client = OpenFeature.getClient(name);
        const counts = createDatadogEvaluationLoggingHook({ clientName: name });
        const exposures = createDatadogExposureLoggingHook({
            clientName: name
        });
        await counts.initialize();
        await exposures.initialize();
        client.setLogger(logger);
        client.addHooks(...hook.hooks, ...exposures.hooks, ...counts.hooks);
        expect(client.getBooleanValue(key, false)).toBe(true);
        expect(client.getBooleanValue(key, false)).toBe(true);
        const failed = client.getBooleanDetails(key, false, {
            hooks: [
                {
                    after() {
                        throw new Error('after');
                    }
                }
            ]
        });
        expect(failed.reason).toBe('ERROR');
    };
    await read('first');
    await read('second');
    expect(cb.mock.calls.map(([event]) => event.shouldSend)).toEqual([
        true,
        false,
        false,
        true,
        false,
        false
    ]);
    expect(cb.mock.calls[0][0].features).toEqual({
        group: '2026',
        cohort: false
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(debug).toHaveBeenCalledWith(
        'Datadog exposure callback threw an exception.'
    );
    expect(native.trackEvaluation).toHaveBeenCalledTimes(6);
    expect(native.trackEvaluation.mock.calls[0][2]).toMatchObject({
        serialId: '0',
        features
    });
    expect(native.trackExposure).not.toHaveBeenCalled();
    expect(native.trackProtectedEvaluation).not.toHaveBeenCalled();
});
