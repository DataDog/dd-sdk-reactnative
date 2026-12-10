/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import {
    DdRum,
    DdSdkReactNative,
    TrackingConsent
} from '@datadog/mobile-react-native-vega';
import { VegaSampleCrash } from '@example-vega/native-crash-module';

import type { ActionSet } from '../src/app/types';
import { currentConsent, setConsent } from '../src/features/consent/actions';
import { createNetworkActions } from '../src/features/network/actions';
import { createScenarioActions } from '../src/features/scenarios/actions';
import { createViewActions } from '../src/features/views/actions';

const context = {
    viewKey: 'Views-navigation-key',
    viewName: 'Views & Sessions',
    isActive: () => true
};
const run = (set: ActionSet, id: string) => {
    const item = set.actions.find(candidate => candidate.id === id);
    if (!item) {
        throw new Error(`Missing action: ${id}`);
    }
    return item.run();
};

beforeEach(() => {
    jest.clearAllMocks();
});

test('manual views restore the navigation view on stop, but never on blur cleanup', async () => {
    const set = createViewActions(context);
    await run(set, 'start-view');
    const key = (DdRum.startView as jest.Mock).mock.calls[0][0];
    await run(set, 'stop-view');
    expect(DdRum.stopView).toHaveBeenCalledWith(key);
    expect(DdRum.startView).toHaveBeenLastCalledWith(
        context.viewKey,
        context.viewName,
        { restoredAfterExample: true }
    );
    await run(set, 'start-view');
    jest.clearAllMocks();
    await set.cleanup?.();
    expect(DdRum.stopView).toHaveBeenCalledTimes(1);
    expect(DdRum.startView).not.toHaveBeenCalled();
});

test('manual resource stop requires a matching start and cleanup closes it', async () => {
    const set = createNetworkActions();
    await expect(run(set, 'stop-resource')).rejects.toThrow(
        'Start a manual resource first'
    );
    await run(set, 'start-resource');
    const key = (DdRum.startResource as jest.Mock).mock.calls[0][0];
    await set.cleanup?.();
    expect(DdRum.stopResource).toHaveBeenCalledWith(key, 200, 'other', 512, {
        source: 'manual-example'
    });
});

test('Run All reuses feature actions and excludes crashes and data deletion', async () => {
    const originalFetch = global.fetch;
    global.fetch = (jest.fn(async () => ({
        status: 200,
        text: async () => 'ok'
    })) as unknown) as typeof fetch;
    try {
        const set = createScenarioActions(context);
        const result = await run(set, 'run-all');
        expect(result).toContain('Quick smoke: completed');
        expect(DdRum.addAction).toHaveBeenCalled();
        expect(DdSdkReactNative.clearUserInfo).toHaveBeenCalled();
        expect(VegaSampleCrash.crashForTesting).not.toHaveBeenCalled();
        expect(DdSdkReactNative.clearAllData).not.toHaveBeenCalled();
        await set.cleanup?.();
    } finally {
        global.fetch = originalFetch;
    }
});

test('consent scenario restores the previous app consent after a failure', async () => {
    await setConsent(TrackingConsent.NOT_GRANTED);
    (DdSdkReactNative.setTrackingConsent as jest.Mock).mockRejectedValueOnce(
        new Error('Consent test failure')
    );
    await expect(
        run(createScenarioActions(context), 'consent')
    ).rejects.toThrow('Consent test failure');
    expect(currentConsent()).toBe(TrackingConsent.NOT_GRANTED);
    expect(DdSdkReactNative.setTrackingConsent).toHaveBeenLastCalledWith(
        TrackingConsent.NOT_GRANTED
    );
    await setConsent(TrackingConsent.GRANTED);
});

test('leaving the scenarios screen prevents later scenario actions from running', async () => {
    const set = createScenarioActions({ ...context, isActive: () => false });
    await run(set, 'run-all');
    expect(DdRum.addAction).not.toHaveBeenCalled();
});
