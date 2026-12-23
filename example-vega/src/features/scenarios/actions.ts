/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import type { Action, ActionSet, ScreenContext } from '../../app/types';
import {
    createConsentActions,
    currentConsent,
    setConsent
} from '../consent/actions';
import { createContextActions } from '../context/actions';
import { createErrorActions } from '../errors/actions';
import { createInteractionActions } from '../interactions/actions';
import { createLogActions } from '../logs/actions';
import { createNetworkActions } from '../network/actions';
import { createViewActions } from '../views/actions';

export function createScenarioActions(context: ScreenContext): ActionSet {
    const sets = [
        createContextActions(),
        createConsentActions(),
        createViewActions(context),
        createInteractionActions(),
        createNetworkActions(),
        createLogActions(),
        createErrorActions()
    ];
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
        sequence('smoke', 'Quick smoke', [
            'add-attribute',
            'log-info',
            'custom-action',
            'start-resource',
            'stop-resource',
            'remove-attribute'
        ]),
        sequence('context', 'Global attributes', [
            'add-attribute',
            'add-attributes',
            'custom-action',
            'remove-attribute',
            'remove-attributes'
        ]),
        sequence('identity', 'User and account context', [
            'set-user',
            'update-user',
            'set-account',
            'update-account',
            'clear-user',
            'clear-account'
        ]),
        sequence('views', 'View lifecycle', [
            'start-view',
            'add-view-attribute',
            'add-view-attributes',
            'remove-view-attribute',
            'remove-view-attributes',
            'stop-view'
        ]),
        sequence('interactions', 'Actions and feature operations', [
            'custom-action',
            'start-action',
            'stop-action',
            'start-success',
            'succeed-operation',
            'start-failure',
            'fail-operation'
        ]),
        sequence('network', 'Automatic and manual resources', [
            'fetch--get',
            'start-resource',
            'stop-resource'
        ]),
        sequence('logs', 'Logs at every level', [
            'log-debug',
            'log-info',
            'log-warn',
            'log-error'
        ]),
        sequence('errors', 'Handled RUM error', ['handled-error']),
        sequence('session', 'Stop session and resume', ['stop-session'])
    ];
    const consent: Action = {
        id: 'consent',
        label: 'Consent pending / granted',
        run: async () => {
            const previous = currentConsent();
            try {
                return await sequence('consent-steps', 'Consent', [
                    'consent-pending',
                    'consent-granted'
                ]).run();
            } finally {
                await setConsent(previous);
            }
        }
    };
    return {
        cleanup: async () => {
            for (const set of sets) {
                await set.cleanup?.();
            }
        },
        actions: [
            ...scenarios,
            consent,
            {
                id: 'run-all',
                label: 'Run all safe scenarios',
                run: async () => {
                    const results: string[] = [];
                    for (const scenario of [...scenarios, consent]) {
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
