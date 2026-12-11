/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { getCancellationErrorName } from '../configurationFetchUtils';

describe('getCancellationErrorName', () => {
    it.each(['AbortError', 'TimeoutError'] as const)(
        'recognizes %s without requiring a particular Error implementation',
        name => {
            expect(getCancellationErrorName({ name })).toBe(name);
        }
    );

    it.each([undefined, null, 42, {}, new Error('network'), { name: 'Other' }])(
        'does not classify %p as cancellation',
        error => {
            expect(getCancellationErrorName(error)).toBeUndefined();
        }
    );

    it('reads an untrusted error name once and contains accessor failures', () => {
        const name = jest.fn().mockReturnValueOnce('AbortError');
        expect(
            getCancellationErrorName(
                Object.defineProperty({}, 'name', { get: name })
            )
        ).toBe('AbortError');
        expect(name).toHaveBeenCalledTimes(1);
        expect(
            getCancellationErrorName({
                get name() {
                    throw new Error('private error');
                }
            })
        ).toBeUndefined();
    });
});
