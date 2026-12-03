/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { DdRum } from '@datadog/mobile-react-native-vega';

import { action, makeKey, wait } from '../../app/types';
import type { ActionSet, ScreenContext } from '../../app/types';

export function createViewActions(context: ScreenContext): ActionSet {
    let activeView: string | undefined;
    const restore = async () => {
        if (context.isActive()) {
            await DdRum.startView(context.viewKey, context.viewName, {
                restoredAfterExample: true
            });
        }
    };
    const stop = async () => {
        if (activeView) {
            await DdRum.stopView(activeView);
            activeView = undefined;
        }
    };
    const start = async (name = 'Manual Example View') => {
        await stop();
        activeView = makeKey('manual-view');
        await DdRum.startView(activeView, name, { source: 'views-example' });
    };
    return {
        cleanup: stop,
        actions: [
            action('start-view', 'Start manual view', () => start()),
            action('stop-view', 'Stop manual view', async () => {
                if (!activeView) {
                    throw new Error('Start a manual view first');
                }
                await stop();
                await restore();
            }),
            action('add-view-attribute', 'Add view attribute', () =>
                DdRum.addViewAttribute('example.view.single', true)
            ),
            action('remove-view-attribute', 'Remove view attribute', () =>
                DdRum.removeViewAttribute('example.view.single')
            ),
            action('add-view-attributes', 'Add view attributes', () =>
                DdRum.addViewAttributes({
                    'example.view.stage': 'testing',
                    'example.view.count': 2
                })
            ),
            action('remove-view-attributes', 'Remove view attributes', () =>
                DdRum.removeViewAttributes([
                    'example.view.stage',
                    'example.view.count'
                ])
            ),
            action('app-displayed', 'Report app fully displayed', () =>
                DdRum.reportAppFullyDisplayed()
            ),
            action(
                'view-cycle',
                'Run checkout / product / search / profile views',
                async () => {
                    try {
                        for (const name of [
                            'Checkout',
                            'Product Detail',
                            'Search Results',
                            'User Profile'
                        ]) {
                            if (!context.isActive()) {
                                break;
                            }
                            await start(name);
                            await wait(250);
                            await stop();
                        }
                    } finally {
                        await restore();
                    }
                }
            ),
            action(
                'stop-session',
                'Stop session and start a new view',
                async () => {
                    await stop();
                    await DdRum.stopSession();
                    await restore();
                }
            )
        ]
    };
}
