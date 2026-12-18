/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { NativeEventEmitter, NativeModules } from 'react-native';

import { ConfigurationLoadingPolicy } from '../ConfigurationLoadingPolicy';
import { DdFlags } from '../DdFlags';
import { FlagsClient } from '../FlagsClient';
import type { FlagCacheEntry } from '../internal';

const context = { targetingKey: 'subject', attributes: { plan: 'pro' } };
const flags = (value: boolean): Record<string, FlagCacheEntry> => ({
    feature: {
        key: 'feature',
        value,
        allocationKey: 'allocation',
        variationKey: String(value),
        reason: 'TARGETING_MATCH',
        doLog: false,
        variationType: 'boolean',
        variationValue: String(value),
        extraLogging: {}
    }
});

describe('configuration loading readiness', () => {
    let emit: (event: unknown) => void;
    let remove: jest.Mock;
    let resolve: (value: Record<string, FlagCacheEntry>) => void;
    let reject: (error: Error) => void;
    let requestId: string;
    let client: FlagsClient;

    beforeEach(() => {
        remove = jest.fn();
        jest.spyOn(
            NativeEventEmitter.prototype,
            'addListener'
        ).mockImplementation((_name, listener) => {
            emit = listener;
            return { remove } as never;
        });
        NativeModules.DdFlags.setEvaluationContextWithUpdates.mockImplementation(
            (_client, id) => {
                requestId = id;
                return new Promise((res, rej) => {
                    resolve = res;
                    reject = rej;
                });
            }
        );
        NativeModules.DdFlags.trackEvaluation.mockResolvedValue(undefined);
        client = new FlagsClient(
            'cache-client',
            ConfigurationLoadingPolicy.create({
                clientReadyOn: 'CONFIGURATION'
            })
        );
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    const fetched = (value: boolean, id = requestId) =>
        emit({
            clientName: 'cache-client',
            requestId: id,
            flags: flags(value)
        });

    it('hydrates JavaScript before readiness and applies the later fetch', async () => {
        const ready = client.setEvaluationContext(context);
        expect(client.getBooleanDetails('feature', false).errorCode).toBe(
            'PROVIDER_NOT_READY'
        );
        resolve(flags(true));
        await ready;
        expect(client.getBooleanValue('feature', false)).toBe(true);
        fetched(false);
        expect(client.getBooleanValue('feature', true)).toBe(false);
        expect(remove).toHaveBeenCalledTimes(1);
    });

    it('keeps a fetched result when it crosses the bridge before cache readiness', async () => {
        const ready = client.setEvaluationContext(context);
        fetched(false);
        resolve(flags(true));
        await ready;
        expect(client.getBooleanValue('feature', true)).toBe(false);
    });

    it('ignores updates and promises for a superseded context', async () => {
        const first = client.setEvaluationContext(context);
        const firstResult = expect(first).rejects.toThrow('replaced');
        const resolveFirst = resolve;
        const emitFirst = emit;
        const firstId = requestId;
        const second = client.setEvaluationContext({
            targetingKey: 'new-subject'
        });
        resolve(flags(false));
        await second;
        emitFirst({
            clientName: 'cache-client',
            requestId: firstId,
            flags: flags(true)
        });
        resolveFirst(flags(true));
        await firstResult;
        expect(client.getBooleanValue('feature', true)).toBe(false);
    });

    it('prevents a pending online result from replacing an offline operation', async () => {
        const ready = client.setEvaluationContext(context);
        const failed = expect(ready).rejects.toThrow('replaced');
        client.resetEvaluationContextWithoutFetching();
        fetched(true);
        resolve(flags(true));
        await failed;
        expect(client.getBooleanDetails('feature', false).errorCode).toBe(
            'PROVIDER_NOT_READY'
        );
    });

    it('removes the listener when initial configuration loading fails', async () => {
        const ready = client.setEvaluationContext(context);
        const failed = expect(ready).rejects.toThrow('unavailable');
        reject(new Error('unavailable'));
        await failed;
        expect(remove).toHaveBeenCalledTimes(1);
    });

    it('retains fetch readiness by default and for piecewise defaults', async () => {
        expect(ConfigurationLoadingPolicy.create()).toEqual(
            ConfigurationLoadingPolicy.DEFAULT
        );
        expect(ConfigurationLoadingPolicy.create({})).toEqual({
            clientReadyOn: 'FETCH'
        });
        NativeModules.DdFlags.setEvaluationContext.mockResolvedValue(
            flags(true)
        );
        const fetchClient = new FlagsClient();
        await fetchClient.setEvaluationContext(context);
        expect(fetchClient.getBooleanValue('feature', false)).toBe(true);
        expect(NativeEventEmitter.prototype.addListener).not.toHaveBeenCalled();
    });

    it('passes the configured policy to subsequently created clients', async () => {
        Object.assign(DdFlags, { clients: {}, isFeatureEnabled: false });
        await DdFlags.enable({
            configurationLoadingPolicy: ConfigurationLoadingPolicy.create({
                clientReadyOn: 'CONFIGURATION'
            })
        });
        const ready = DdFlags.getClient('cache-client').setEvaluationContext(
            context
        );
        resolve(flags(true));
        await ready;
        expect(NativeModules.DdFlags.enable).toHaveBeenCalledWith(
            expect.objectContaining({
                configurationLoadingPolicy: { clientReadyOn: 'CONFIGURATION' }
            })
        );
    });
});
