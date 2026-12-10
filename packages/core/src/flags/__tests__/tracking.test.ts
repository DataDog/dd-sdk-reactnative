/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { SdkVerbosity } from '../../config/types/SdkVerbosity';

jest.mock('../../InternalLog', () => ({
    InternalLog: { verbosity: 'warn', log: jest.fn() }
}));
jest.mock('../../specs/NativeDdFlags', () => ({ getNativeDdFlags: jest.fn() }));

describe.each([
    'trackExposure',
    'trackProtectedEvaluation',
    'trackRumEvaluation'
] as const)(
    '%s native delivery failure isolation and bounded diagnostics',
    method => {
        let native: Record<typeof method, jest.Mock>;
        let getNative: jest.Mock;
        let log: jest.Mock;
        let internalLog: typeof import('../../InternalLog').InternalLog;
        let submit: () => void;

        beforeEach(() => {
            jest.resetModules();
            getNative = jest.requireMock('../../specs/NativeDdFlags')
                .getNativeDdFlags;
            internalLog = jest.requireMock('../../InternalLog').InternalLog;
            log = jest.mocked(internalLog.log);
            native = {
                [method]: jest.fn().mockResolvedValue(undefined)
            } as Record<typeof method, jest.Mock>;
            getNative.mockReturnValue(native);
            const tracking = jest.requireActual<typeof import('../tracking')>(
                '../tracking'
            );
            submit = () => {
                const context = { targetingKey: 'user', attributes: {} };
                if (method === 'trackExposure') {
                    tracking.__ddTrackFlagExposure(
                        'default',
                        'flag',
                        {
                            allocationKey: 'allocation',
                            variationKey: 'on',
                            doLog: true
                        },
                        context
                    );
                } else if (method === 'trackProtectedEvaluation') {
                    tracking.__ddTrackFlagEvaluationEvent(
                        'default',
                        'flag',
                        null,
                        context,
                        null,
                        false,
                        'user'
                    );
                } else {
                    tracking.__ddTrackFlagRumEvaluation(
                        'default',
                        'flag',
                        'on',
                        context
                    );
                }
            };
        });

        it.each(
            [undefined, SdkVerbosity.ERROR].flatMap(verbosity =>
                [
                    'missing native module',
                    'unsupported native method',
                    'native call failed'
                ].map(reason => [verbosity, reason] as const)
            )
        )(
            'preserves a suppressed warning at verbosity %s for %s',
            async (verbosity, reason) => {
                internalLog.verbosity = verbosity;
                if (reason === 'missing native module') {
                    getNative.mockReturnValue(null);
                } else if (reason === 'unsupported native method') {
                    getNative.mockReturnValue({});
                } else {
                    native[method].mockRejectedValue(
                        new Error('native rejected')
                    );
                }
                submit();
                await Promise.resolve();
                expect(log).not.toHaveBeenCalled();

                internalLog.verbosity = SdkVerbosity.WARN;
                submit();
                submit();
                await Promise.resolve();
                expect(log).toHaveBeenCalledTimes(1);
                expect(log).toHaveBeenCalledWith(
                    expect.stringContaining(`${method}: ${reason}`),
                    SdkVerbosity.WARN
                );
            }
        );

        it('warns once per failure reason and still retries native delivery', async () => {
            getNative.mockReturnValue(null);
            submit();
            submit();
            getNative.mockReturnValue({});
            submit();
            submit();
            getNative.mockReturnValue(native);
            native[method].mockRejectedValue(new Error('native rejected'));
            submit();
            submit();
            await Promise.resolve();

            expect(log).toHaveBeenCalledTimes(3);
            for (const reason of [
                'missing native module',
                'unsupported native method',
                'native call failed'
            ]) {
                expect(log).toHaveBeenCalledWith(
                    expect.stringContaining(`${method}: ${reason}`),
                    SdkVerbosity.WARN
                );
            }
            if (method === 'trackProtectedEvaluation') {
                expect(log).not.toHaveBeenCalledWith(
                    expect.stringContaining('native rejected'),
                    SdkVerbosity.WARN
                );
            } else {
                expect(log).toHaveBeenCalledWith(
                    expect.stringContaining('native rejected'),
                    SdkVerbosity.WARN
                );
            }
            native[method].mockResolvedValue(undefined);
            submit();
            expect(native[method]).toHaveBeenCalledTimes(3);
            expect(log).toHaveBeenCalledTimes(3);
        });

        it('contains synchronous failures and warns only once', () => {
            native[method].mockImplementation(() => {
                throw new Error('bridge unavailable');
            });
            expect(submit).not.toThrow();
            expect(submit).not.toThrow();
            expect(log).toHaveBeenCalledTimes(1);
            if (method === 'trackProtectedEvaluation') {
                expect(log).not.toHaveBeenCalledWith(
                    expect.stringContaining('bridge unavailable'),
                    SdkVerbosity.WARN
                );
            } else {
                expect(log).toHaveBeenCalledWith(
                    expect.stringContaining('bridge unavailable'),
                    SdkVerbosity.WARN
                );
            }
        });

        it.each([
            'missing native module',
            'unsupported native method',
            'native call failed'
        ])('retries a failed diagnostic for %s', async reason => {
            if (reason === 'missing native module') {
                getNative.mockReturnValue(null);
            } else if (reason === 'unsupported native method') {
                getNative.mockReturnValue({});
            } else {
                native[method].mockRejectedValue(new Error('native rejected'));
            }
            log.mockImplementationOnce(() => {
                throw new Error('logger unavailable');
            });

            expect(submit).not.toThrow();
            await Promise.resolve();
            expect(log).toHaveBeenCalledTimes(1);

            submit();
            submit();
            await Promise.resolve();
            expect(log).toHaveBeenCalledTimes(2);
            expect(log).toHaveBeenLastCalledWith(
                expect.stringContaining(`${method}: ${reason}`),
                SdkVerbosity.WARN
            );
        });
    }
);
