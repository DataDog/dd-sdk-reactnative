/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import * as DatadogSdk from '@datadog/mobile-react-native';
import { OpenFeature } from '@openfeature/web-sdk';
import { Platform } from 'react-native';

import { InternalLog } from '../../../core/src/InternalLog';
import { SdkVerbosity } from '../../../core/src/config/types/SdkVerbosity';
import { DatadogCoreProvider } from '../rules-based';
import {
    createDatadogExposureLoggingHook,
    createDatadogEvaluationLoggingHook,
    createDatadogRumTrackingHook
} from '../tracking';

import {
    matchingContext,
    precomputedConfiguration
} from './__utils__/coreConfiguration';

jest.mock('@datadog/mobile-react-native', () => ({ __esModule: true }));

const trackingFactories = [
    [createDatadogExposureLoggingHook, '__ddTrackFlagExposure'],
    [createDatadogEvaluationLoggingHook, '__ddTrackFlagEvaluationEvent'],
    [createDatadogRumTrackingHook, '__ddTrackFlagRumEvaluation']
] as const;

describe.each(['android', 'ios'] as const)(
    'tracking hook core compatibility on %s',
    platform => {
        beforeEach(() => {
            jest.replaceProperty(Platform, 'OS', platform);
            jest.spyOn(console, 'warn').mockImplementation(() => {});
            InternalLog.verbosity = undefined;
        });

        afterEach(async () => {
            await OpenFeature.clearProviders();
            await OpenFeature.clearContext();
            jest.restoreAllMocks();
            Reflect.deleteProperty(DatadogSdk, '__ddTrackFlagExposure');
            Reflect.deleteProperty(DatadogSdk, '__ddTrackFlagEvaluationEvent');
            Reflect.deleteProperty(DatadogSdk, '__ddTrackFlagRumEvaluation');
            Reflect.deleteProperty(DatadogSdk, 'InternalLog');
            Reflect.deleteProperty(DatadogSdk, 'SdkVerbosity');
            InternalLog.verbosity = undefined;
        });

        it.each(trackingFactories)(
            'warns once and leaves evaluation working when %s is unavailable',
            async (create, method) => {
                const tracking = create();
                const provider = new DatadogCoreProvider();
                provider.setConfiguration(precomputedConfiguration());
                await OpenFeature.setProviderAndWait(provider, matchingContext);
                const client = OpenFeature.getClient();
                client.addHooks(...tracking.hooks);

                await tracking.initialize();
                await tracking.initialize();
                for (let i = 0; i < 10; i++) {
                    expect(client.getBooleanValue('boolean-flag', false)).toBe(
                        true
                    );
                }
                await tracking.shutdown();
                await tracking.initialize();
                expect(console.warn).toHaveBeenCalledTimes(1);
                expect(console.warn).toHaveBeenCalledWith(
                    expect.stringContaining(method)
                );

                const record = jest.fn();
                Object.assign(DatadogSdk, { [method]: record });
                await tracking.initialize();
                expect(client.getBooleanValue('boolean-flag', false)).toBe(
                    true
                );
                expect(record).toHaveBeenCalledTimes(1);
                expect(console.warn).toHaveBeenCalledTimes(1);
            }
        );

        describe.each(trackingFactories)(
            'diagnostics for %s',
            (create, method) => {
                it.each([
                    SdkVerbosity.DEBUG,
                    SdkVerbosity.INFO,
                    SdkVerbosity.WARN
                ])('uses InternalLog once at verbosity %s', async verbosity => {
                    Object.assign(DatadogSdk, { InternalLog, SdkVerbosity });
                    InternalLog.verbosity = verbosity;
                    const log = jest.spyOn(InternalLog, 'log');
                    const tracking = create();

                    await tracking.initialize();
                    await tracking.initialize();
                    await tracking.shutdown();
                    await tracking.initialize();

                    expect(log).toHaveBeenCalledTimes(1);
                    expect(log).toHaveBeenCalledWith(
                        expect.stringContaining(method),
                        SdkVerbosity.WARN
                    );
                    expect(console.warn).toHaveBeenCalledTimes(1);
                    expect(console.warn).toHaveBeenCalledWith(
                        expect.stringMatching(
                            /^DATADOG: Tracking hook disabled/
                        )
                    );
                });

                it.each([undefined, SdkVerbosity.ERROR])(
                    'defers the warning while verbosity is %s',
                    async verbosity => {
                        Object.assign(DatadogSdk, {
                            InternalLog,
                            SdkVerbosity
                        });
                        InternalLog.verbosity = verbosity;
                        const tracking = create();
                        await tracking.initialize();
                        await tracking.initialize();
                        expect(console.warn).not.toHaveBeenCalled();

                        InternalLog.verbosity = SdkVerbosity.WARN;
                        await tracking.initialize();
                        await tracking.initialize();
                        expect(console.warn).toHaveBeenCalledTimes(1);
                    }
                );

                it('contains InternalLog failures without falling back to console', async () => {
                    Object.assign(DatadogSdk, { InternalLog, SdkVerbosity });
                    InternalLog.verbosity = SdkVerbosity.WARN;
                    const log = jest
                        .spyOn(InternalLog, 'log')
                        .mockImplementation(() => {
                            throw new Error('logger unavailable');
                        });

                    const tracking = create();
                    await expect(
                        tracking.initialize()
                    ).resolves.toBeUndefined();
                    expect(console.warn).not.toHaveBeenCalled();

                    const provider = new DatadogCoreProvider();
                    provider.setConfiguration(precomputedConfiguration());
                    await OpenFeature.setProviderAndWait(
                        provider,
                        matchingContext
                    );
                    const client = OpenFeature.getClient();
                    client.addHooks(...tracking.hooks);
                    expect(client.getBooleanValue('boolean-flag', false)).toBe(
                        true
                    );

                    log.mockRestore();
                    await tracking.initialize();
                    await tracking.initialize();
                    expect(console.warn).toHaveBeenCalledTimes(1);
                });

                it('contains a failing legacy console fallback and retries it', async () => {
                    jest.mocked(console.warn).mockImplementationOnce(() => {
                        throw new Error('console unavailable');
                    });

                    const tracking = create();
                    await expect(
                        tracking.initialize()
                    ).resolves.toBeUndefined();
                    await tracking.initialize();
                    await tracking.initialize();
                    expect(console.warn).toHaveBeenCalledTimes(2);
                });
            }
        );
    }
);
