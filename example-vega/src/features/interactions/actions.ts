/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import {
    DdRum,
    RumActionType,
    FeatureOperationFailure
} from '@datadog/mobile-react-native-vega';

import { action, makeKey, wait } from '../../app/types';
import type { ActionSet } from '../../app/types';

export function createInteractionActions(): ActionSet {
    let activeAction: string | undefined;
    const operations = new Map<string, string>();
    const stop = async () => {
        if (activeAction) {
            await DdRum.stopAction(RumActionType.CUSTOM, activeAction);
            activeAction = undefined;
        }
    };
    const begin = async (outcome: string) => {
        if (operations.has(outcome)) {
            throw new Error(`Finish the ${outcome} operation first`);
        }
        const key = makeKey('operation');
        await DdRum.startFeatureOperation(`example.${outcome}`, key);
        operations.set(outcome, key);
    };
    const finish = async (outcome: string) => {
        const key = operations.get(outcome);
        if (!key) {
            throw new Error(`Start the ${outcome} operation first`);
        }
        if (outcome === 'success') {
            await DdRum.succeedFeatureOperation('example.success', key);
        } else {
            await DdRum.failFeatureOperation(
                'example.failure',
                key,
                FeatureOperationFailure.ERROR
            );
        }
        operations.delete(outcome);
    };
    return {
        cleanup: async () => {
            await stop();
            for (const outcome of operations.keys()) {
                await finish(outcome);
            }
        },
        actions: [
            action(
                'automatic-interaction',
                'Automatic interaction (press this button)',
                async () => undefined,
                'Button press executed; automatic interaction tracking is configured'
            ),
            action('custom-action', 'Add custom action', () =>
                DdRum.addAction(RumActionType.CUSTOM, 'Example Custom Action', {
                    source: 'interactions-example'
                })
            ),
            action('tap-action', 'Add tap action', async () => {
                await wait(150);
                await DdRum.addAction(RumActionType.TAP, 'Example Tap');
            }),
            action('start-action', 'Start continuous action', async () => {
                if (activeAction) {
                    throw new Error('Stop the current action first');
                }
                await wait(150);
                activeAction = makeKey('Example Action');
                await DdRum.startAction(RumActionType.CUSTOM, activeAction);
            }),
            action('stop-action', 'Stop continuous action', async () => {
                if (!activeAction) {
                    throw new Error('Start an action first');
                }
                await stop();
            }),
            action('start-success', 'Start success operation', () =>
                begin('success')
            ),
            action('succeed-operation', 'Succeed operation', () =>
                finish('success')
            ),
            action('start-failure', 'Start failure operation', () =>
                begin('failure')
            ),
            action('fail-operation', 'Fail operation', () => finish('failure'))
        ]
    };
}
