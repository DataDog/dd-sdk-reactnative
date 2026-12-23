/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { DdLogs, ErrorSource } from '@datadog/mobile-react-native-vega';

import { action } from '../../app/types';
import type { ActionSet } from '../../app/types';

export const createLogActions = (): ActionSet => ({
    actions: [
        ...(['debug', 'info', 'warn'] as const).map(level =>
            action(`log-${level}`, `Send ${level} log`, () =>
                DdLogs[level](`Vega example ${level} log`, {
                    source: 'logs-example',
                    levelTested: level,
                    timestamp: Date.now()
                })
            )
        ),
        action('log-error', 'Send error log with details', async () => {
            const error = new Error('Example error log details');
            await DdLogs.error(
                'Vega example error log',
                'VegaExampleError',
                error.message,
                error.stack,
                { source: 'logs-example' },
                'vega-example-log-error',
                ErrorSource.CUSTOM
            );
        })
    ]
});
