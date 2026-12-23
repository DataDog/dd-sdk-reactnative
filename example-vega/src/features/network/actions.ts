/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { DdRum } from '@datadog/mobile-react-native-vega';

import { action, makeKey } from '../../app/types';
import type { ActionSet } from '../../app/types';

export async function request(path: string): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const start = Date.now();
    try {
        const response = await fetch(`https://httpbin.org${path}`, {
            signal: controller.signal
        });
        const body = await response.text();
        return `HTTP ${response.status} · ${Date.now() - start} ms · ${
            body.length
        } response characters`;
    } finally {
        clearTimeout(timeout);
    }
}

export function createNetworkActions(): ActionSet {
    let resourceKey: string | undefined;
    const stop = async () => {
        if (resourceKey) {
            await DdRum.stopResource(resourceKey, 200, 'other', 512, {
                source: 'manual-example'
            });
            resourceKey = undefined;
        }
    };
    return {
        cleanup: stop,
        actions: [
            ...['/get', '/json', '/status/200', '/status/404'].map(path => ({
                id: `fetch-${path.replace(/\W/g, '-')}`,
                label: `GET ${path}`,
                run: () => request(path)
            })),
            {
                id: 'fetch-all',
                label: 'Run all HTTP requests',
                run: async () => {
                    const results: string[] = [];
                    for (const path of [
                        '/get',
                        '/json',
                        '/status/200',
                        '/status/404'
                    ]) {
                        results.push(`${path}: ${await request(path)}`);
                    }
                    return results.join('\n');
                }
            },
            action('start-resource', 'Start manual resource', async () => {
                if (resourceKey) {
                    throw new Error('Stop the current resource first');
                }
                resourceKey = makeKey('manual-resource');
                await DdRum.startResource(
                    resourceKey,
                    'GET',
                    'https://example.com/manual',
                    { source: 'manual-example' }
                );
            }),
            action(
                'stop-resource',
                'Stop manual resource (synthetic 200)',
                async () => {
                    if (!resourceKey) {
                        throw new Error('Start a manual resource first');
                    }
                    await stop();
                }
            )
        ]
    };
}
