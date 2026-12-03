/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { InternalLog } from '../../InternalLog';
import { assignmentExtras } from '../assignment';

it('keeps the first valid typed feature and warns once for each unknown route', () => {
    const log = jest.spyOn(InternalLog, 'log').mockImplementation(() => {});
    try {
        expect(assignmentExtras({ serialId: 0, features: {} })).toEqual({
            serialId: '0'
        });
        expect(
            assignmentExtras({
                features: [
                    null,
                    { key: 'group', value: {}, destinations: ['HOOK'] },
                    { key: 'other', value: false, destinations: ['unknown'] },
                    {
                        key: 'group',
                        value: '2026',
                        destinations: ['unknown', 'HOOK', 'EXPOSURE']
                    },
                    { key: 'group', value: true, destinations: ['EVALUATION'] },
                    { key: 'count', value: 0, destinations: ['EVALUATION'] }
                ],
                serialId: '9007199254740993'
            })
        ).toEqual({
            serialId: '9007199254740993',
            features: [
                { key: 'other', value: false, destinations: ['unknown'] },
                {
                    key: 'group',
                    value: '2026',
                    destinations: ['unknown', 'HOOK', 'EXPOSURE']
                },
                { key: 'count', value: 0, destinations: ['EVALUATION'] }
            ]
        });
        expect(log).toHaveBeenCalledTimes(1);
    } finally {
        log.mockRestore();
    }
});
