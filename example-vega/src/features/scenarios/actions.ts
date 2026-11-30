/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import type { Action, ActionSet, ScreenContext } from '../../app/types';
import { createNetworkActions } from '../network/actions';
import { createViewActions } from '../views/actions';

export function createScenarioActions(context: ScreenContext): ActionSet {
    const sets = [createViewActions(context), createNetworkActions()];
    const actions = new Map(
        sets.flatMap(set => set.actions.map(item => [item.id, item] as const))
    );
    const sequence = (id: string, label: string, steps: string[]): Action => ({
        id,
        label,
        run: async () => {
            const results: string[] = [];
            for (const step of steps) {
                if (!context.isActive()) {
                    break;
                }
                const item = actions.get(step);
                if (!item || item.destructive) {
                    throw new Error(`Unsafe or unknown scenario step: ${step}`);
                }
                const message = await item.run();
                results.push(`${item.label}: ${message}`);
            }
            return results.join('\n');
        }
    });
    const scenarios = [
        sequence('smoke', 'Quick smoke', ['start-resource', 'stop-resource']),
        sequence('views', 'View lifecycle', [
            'start-view',
            'add-view-attribute',
            'add-view-attributes',
            'remove-view-attribute',
            'remove-view-attributes',
            'stop-view'
        ]),
        sequence('network', 'Automatic and manual resources', [
            'fetch--get',
            'start-resource',
            'stop-resource'
        ]),
        sequence('session', 'Stop session and resume', ['stop-session'])
    ];
    return {
        cleanup: async () => {
            for (const set of sets) {
                await set.cleanup?.();
            }
        },
        actions: [
            ...scenarios,
            {
                id: 'run-all',
                label: 'Run all safe scenarios',
                run: async () => {
                    const results: string[] = [];
                    for (const scenario of scenarios) {
                        if (!context.isActive()) {
                            break;
                        }
                        await scenario.run();
                        results.push(`${scenario.label}: completed`);
                    }
                    return results.join('\n');
                }
            }
        ]
    };
}
