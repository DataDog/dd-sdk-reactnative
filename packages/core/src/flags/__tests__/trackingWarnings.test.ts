/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { SdkVerbosity } from '../../config/types/SdkVerbosity';
import type { EvaluationContext } from '../types';

jest.mock('../../InternalLog', () => ({
    InternalLog: { verbosity: 'warn', log: jest.fn() }
}));
jest.mock('../../specs/NativeDdFlags', () => ({ getNativeDdFlags: jest.fn() }));

describe('tracking context diagnostics', () => {
    let tracking: typeof import('../tracking');
    let internalLog: typeof import('../../InternalLog').InternalLog;
    let log: jest.Mock;
    let native: {
        trackExposure: jest.Mock;
        trackRumEvaluation: jest.Mock;
    };

    beforeEach(() => {
        jest.resetModules();
        internalLog = jest.requireMock('../../InternalLog').InternalLog;
        log = jest.mocked(internalLog.log);
        native = {
            trackExposure: jest.fn().mockResolvedValue(undefined),
            trackRumEvaluation: jest.fn().mockResolvedValue(undefined)
        };
        jest.requireMock(
            '../../specs/NativeDdFlags'
        ).getNativeDdFlags.mockReturnValue(native);
        tracking = jest.requireActual<typeof import('../tracking')>(
            '../tracking'
        );
    });

    function trackBoth(context: EvaluationContext): void {
        tracking.__ddTrackFlagExposure(
            'default',
            'flag',
            { allocationKey: 'allocation', variationKey: 'on', doLog: true },
            context
        );
        tracking.__ddTrackFlagRumEvaluation('default', 'flag', 'on', context);
    }

    it('warns once per category across both hooks and changing attribute names', () => {
        for (let i = 0; i < 10; i++) {
            const attributes = {
                plan: 'pro',
                [`nested-${i}`]: { city: 'Paris' }
            };
            const context = {
                targetingKey: 42 as never,
                attributes: attributes as never
            };
            trackBoth(context);
            expect(context.targetingKey).toBe(42);
            expect(context.attributes).toBe(attributes);
        }

        expect(log).toHaveBeenCalledTimes(2);
        expect(log).toHaveBeenCalledWith(
            expect.stringContaining('targetingKey is not a string'),
            SdkVerbosity.WARN
        );
        expect(log).toHaveBeenCalledWith(
            expect.stringContaining('Non-primitive context value'),
            SdkVerbosity.WARN
        );
        for (const method of ['trackExposure', 'trackRumEvaluation'] as const) {
            expect(native[method]).toHaveBeenCalledTimes(10);
            for (const call of native[method].mock.calls) {
                expect(call.slice(3)).toEqual(['', { plan: 'pro' }]);
            }
        }
    });

    it('preserves supported context values without diagnostics', () => {
        trackBoth({
            targetingKey: 'user',
            attributes: {
                plan: 'pro',
                count: 2,
                beta: false,
                nullable: null,
                omitted: undefined
            }
        });
        expect(log).not.toHaveBeenCalled();
        for (const method of ['trackExposure', 'trackRumEvaluation'] as const) {
            expect(native[method].mock.calls[0].slice(3)).toEqual([
                'user',
                { plan: 'pro', count: 2, beta: false, nullable: null }
            ]);
        }
    });

    it.each([undefined, SdkVerbosity.ERROR])(
        'preserves suppressed context warnings at verbosity %s',
        verbosity => {
            const context = {
                targetingKey: 42 as never,
                attributes: { nested: {} as never }
            };
            internalLog.verbosity = verbosity;
            trackBoth(context);
            expect(log).not.toHaveBeenCalled();

            internalLog.verbosity = SdkVerbosity.WARN;
            trackBoth(context);
            trackBoth(context);
            expect(log).toHaveBeenCalledTimes(2);
            expect(native.trackExposure).toHaveBeenCalledTimes(3);
            expect(native.trackRumEvaluation).toHaveBeenCalledTimes(3);
        }
    );

    it('retries a failed diagnostic without interrupting normalized delivery', () => {
        const context = {
            targetingKey: 'user',
            attributes: { nested: {} as never, plan: 'pro' }
        };
        log.mockImplementationOnce(() => {
            throw new Error('logger unavailable');
        });

        expect(() => trackBoth(context)).not.toThrow();
        trackBoth(context);
        expect(log).toHaveBeenCalledTimes(2);
        for (const method of ['trackExposure', 'trackRumEvaluation'] as const) {
            expect(native[method]).toHaveBeenCalledTimes(2);
            expect(native[method].mock.calls[0].slice(3)).toEqual([
                'user',
                { plan: 'pro' }
            ]);
        }
    });
});
