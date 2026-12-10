/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { DdRum, ErrorSource } from '@datadog/mobile-react-native-vega';
import { VegaSampleCrash } from '@example-vega/native-crash-module';

import { action } from '../../app/types';
import type { ActionSet } from '../../app/types';

export const createErrorActions = (): ActionSet => ({
    actions: [
        action('handled-error', 'Report handled error', async () => {
            const error = new Error('Vega example handled error');
            await DdRum.addError(
                error.message,
                ErrorSource.CUSTOM,
                error.stack || '',
                { handled: true },
                Date.now(),
                'vega-example-error'
            );
        }),
        action(
            'automatic-error',
            'Report automatic JavaScript error',
            async () => {
                console.error(
                    new Error('Vega example automatic JavaScript error')
                );
            }
        ),
        {
            ...action('crash-javascript', 'Crash JavaScript', async () => {
                setTimeout(() => {
                    throw new Error('Vega example uncaught exception');
                }, 0);
            }),
            destructive: true
        },
        {
            ...action('crash-native', 'Crash app-owned native module', () =>
                VegaSampleCrash.crashForTesting()
            ),
            destructive: true
        }
    ]
});
