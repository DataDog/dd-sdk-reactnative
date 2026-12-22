/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { NativeModules } from 'react-native';

import { InternalLog } from '../../InternalLog';
import { SdkVerbosity } from '../../config/types/SdkVerbosity';
import { DdFlags } from '../DdFlags';
import { configurationFromString } from '../configuration';

jest.spyOn(NativeModules.DdFlags, 'setEvaluationContext').mockResolvedValue({
    'test-boolean-flag': {
        key: 'test-boolean-flag',
        value: true,
        allocationKey: '',
        variationKey: 'true',
        reason: 'STATIC',
        doLog: true,
        // Internal fields for Android.
        variationType: '',
        variationValue: '',
        extraLogging: {}
    },
    'test-string-flag': {
        key: 'test-string-flag',
        value: 'hello world',
        allocationKey: '',
        variationKey: 'Hello World',
        reason: 'STATIC',
        doLog: true,
        // Internal fields for Android.
        variationType: '',
        variationValue: '',
        extraLogging: {}
    },
    'test-number-flag': {
        key: 'test-number-flag',
        value: 42,
        allocationKey: '',
        variationKey: '42',
        reason: 'STATIC',
        doLog: true,
        // Internal fields for Android.
        variationType: '',
        variationValue: '',
        extraLogging: {}
    },
    'test-object-flag': {
        key: 'test-object-flag',
        value: { greeting: 'Greeting from the native side!' },
        allocationKey: '',
        variationKey: 'Native Greeting',
        reason: 'STATIC',
        doLog: true,
        // Internal fields for Android.
        variationType: '',
        variationValue: '',
        extraLogging: {}
    }
});

jest.mock('../../InternalLog', () => {
    return {
        InternalLog: { log: jest.fn() },
        DATADOG_MESSAGE_PREFIX: 'DATADOG:'
    };
});

describe('FlagsClient', () => {
    beforeEach(async () => {
        jest.clearAllMocks();

        // Reset state of the global DdFlags instance.
        Object.assign(DdFlags, {
            isFeatureEnabled: false,
            clients: {}
        });

        await DdFlags.enable();
    });

    describe('offline evaluator subject presence', () => {
        const evaluator = () => ({
            reconcile: jest.fn(() => ({ status: 'ready' as const })),
            evaluate: jest.fn()
        });

        it('preserves presence on the named client across evaluator/direct configuration replacement', () => {
            const client = DdFlags.getClient('presence');
            const initial = evaluator();
            client.__ddSetOfflineEvaluator(() => initial);
            expect(initial.reconcile).toHaveBeenLastCalledWith(
                undefined,
                undefined
            );
            const anonymous = {
                targetingKey: '',
                attributes: { country: 'CA' }
            };
            client.__ddSetOfflineEvaluationContext(anonymous, false);
            expect(initial.reconcile).toHaveBeenLastCalledWith(
                anonymous,
                false
            );

            client.setConfiguration(configurationFromString('invalid'));
            const replacement = evaluator();
            DdFlags.getClient('presence').__ddSetOfflineEvaluator(
                () => replacement
            );
            expect(replacement.reconcile).toHaveBeenLastCalledWith(
                anonymous,
                false
            );
            client.setEvaluationContextWithoutFetching(anonymous);
            expect(replacement.reconcile).toHaveBeenLastCalledWith(
                anonymous,
                true
            );
            client.resetEvaluationContextWithoutFetching();
            expect(replacement.reconcile).toHaveBeenLastCalledWith(
                undefined,
                undefined
            );
            expect(
                NativeModules.DdFlags.setEvaluationContext
            ).not.toHaveBeenCalled();
        });

        it('keeps online normalization authoritative and clears stale offline presence', async () => {
            const client = DdFlags.getClient('presence-online');
            client.__ddSetOfflineEvaluator(evaluator);
            client.__ddSetOfflineEvaluationContext({ targetingKey: '' }, false);
            await client.setEvaluationContext({
                targetingKey: '',
                attributes: {}
            });
            expect(
                NativeModules.DdFlags.setEvaluationContext
            ).toHaveBeenCalledWith('presence-online', '', {});
            const replacement = evaluator();
            client.__ddSetOfflineEvaluator(() => replacement);
            expect(replacement.reconcile).toHaveBeenLastCalledWith(
                { targetingKey: '', attributes: {} },
                true
            );
        });

        it('clears offline presence when an online fetch discards the overlay and fails', async () => {
            const client = DdFlags.getClient('presence-failed-fetch');
            client.__ddSetOfflineEvaluator(evaluator);
            client.__ddSetOfflineEvaluationContext({ targetingKey: '' }, false);
            NativeModules.DdFlags.setEvaluationContext.mockRejectedValueOnce(
                new Error('fetch failed')
            );
            await expect(
                client.setEvaluationContext({ targetingKey: 'user' })
            ).rejects.toThrow('fetch failed');
            const replacement = evaluator();
            client.__ddSetOfflineEvaluator(() => replacement);
            expect(replacement.reconcile).toHaveBeenLastCalledWith(
                undefined,
                undefined
            );
        });
    });

    describe('offline evaluator tracking', () => {
        it('tracks only successful delegate results, using the flag and context the delegate selected', () => {
            const client = DdFlags.getClient('delegate-tracking');
            const flag = {
                key: 'flag',
                value: true,
                allocationKey: 'allocation',
                variationKey: 'on',
                variationType: 'boolean',
                variationValue: 'true',
                reason: 'TARGETING_MATCH',
                doLog: true,
                extraLogging: {},
                serialId: '7'
            };
            const context = {
                targetingKey: 'user',
                attributes: { country: 'US' }
            };
            let errorCode: 'TYPE_MISMATCH' | undefined = 'TYPE_MISMATCH';
            client.__ddSetOfflineEvaluator(() => ({
                reconcile: () => ({ status: 'ready' as const }),
                evaluate: <T>(key: string, defaultValue: T) => ({
                    details: {
                        key,
                        value: defaultValue,
                        reason: errorCode ? 'ERROR' : 'TARGETING_MATCH',
                        errorCode
                    },
                    exposure: { flag, context }
                })
            }));
            expect(client.getBooleanDetails('flag', false).errorCode).toBe(
                'TYPE_MISMATCH'
            );
            expect(
                NativeModules.DdFlags.trackEvaluation
            ).not.toHaveBeenCalled();
            errorCode = undefined;
            client.getBooleanDetails('flag', false);
            expect(NativeModules.DdFlags.trackEvaluation).toHaveBeenCalledWith(
                'delegate-tracking',
                'flag',
                flag,
                'user',
                {
                    country: 'US'
                }
            );
        });
    });

    describe('setEvaluationContext', () => {
        it('should set the evaluation context', async () => {
            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'test-user-1',
                attributes: { country: 'US' }
            });

            expect(
                NativeModules.DdFlags.setEvaluationContext
            ).toHaveBeenCalledWith('default', 'test-user-1', { country: 'US' });
        });

        it('should throw an error if there is an error setting the evaluation context', async () => {
            NativeModules.DdFlags.setEvaluationContext.mockRejectedValueOnce(
                new Error(
                    "A network error occurred while fetching feature flags for client 'default'."
                )
            );

            const flagsClient = DdFlags.getClient();

            await expect(
                flagsClient.setEvaluationContext({
                    targetingKey: 'test-user-1',
                    attributes: { country: 'US' }
                })
            ).rejects.toThrow(
                "A network error occurred while fetching feature flags for client 'default'."
            );

            expect(InternalLog.log).toHaveBeenCalledWith(
                "Error setting flag evaluation context: A network error occurred while fetching feature flags for client 'default'.",
                SdkVerbosity.WARN
            );
        });

        it('clears a prior offline error status on a successful fetch', async () => {
            const flagsClient = DdFlags.getClient();

            // An offline op with no configuration loaded leaves the client in an error status.
            flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: 'test-user-1',
                attributes: {}
            });
            expect(
                flagsClient.getBooleanDetails('test-boolean-flag', false)
            ).toMatchObject({ errorCode: 'PROVIDER_NOT_READY' });

            // A successful online fetch is authoritative and must serve the fetched flags rather
            // than keep returning coded defaults from the stale error status.
            await flagsClient.setEvaluationContext({
                targetingKey: 'test-user-1',
                attributes: {}
            });
            expect(
                flagsClient.getBooleanValue('test-boolean-flag', false)
            ).toBe(true);
        });
    });

    describe('getDetails', () => {
        it('should succesfully return flag details for flags', async () => {
            // Flag values are mocked in the __mocks__/react-native.ts file.
            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'test-user-1',
                attributes: { country: 'US' }
            });

            const booleanDetails = flagsClient.getBooleanDetails(
                'test-boolean-flag',
                false
            );
            const stringDetails = flagsClient.getStringDetails(
                'test-string-flag',
                'Default value'
            );
            const numberDetails = flagsClient.getNumberDetails(
                'test-number-flag',
                -2
            );
            const objectDetails = flagsClient.getObjectDetails(
                'test-object-flag',
                { greeting: 'Default value' }
            );

            expect(booleanDetails).toMatchObject({
                value: true,
                variant: 'true',
                reason: 'STATIC'
            });
            expect(stringDetails).toMatchObject({
                value: 'hello world',
                variant: 'Hello World',
                reason: 'STATIC'
            });
            expect(numberDetails).toMatchObject({
                value: 42,
                variant: '42',
                reason: 'STATIC'
            });
            expect(objectDetails).toMatchObject({
                value: { greeting: 'Greeting from the native side!' },
                variant: 'Native Greeting',
                reason: 'STATIC'
            });
        });

        it('returns the flag details when native tracking throws synchronously', async () => {
            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'test-user-1',
                attributes: { country: 'US' }
            });
            jest.spyOn(
                NativeModules.DdFlags,
                'trackEvaluation'
            ).mockImplementationOnce(() => {
                throw new Error('native bridge unavailable');
            });

            const details = flagsClient.getBooleanDetails(
                'test-boolean-flag',
                false
            );

            expect(details).toMatchObject({
                value: true,
                variant: 'true',
                reason: 'STATIC'
            });
            expect(InternalLog.log).toHaveBeenCalledWith(
                'Error tracking flag evaluation: native bridge unavailable',
                SdkVerbosity.WARN
            );
        });

        it('should return PROVIDER_NOT_READY if evaluation context is not set', () => {
            const flagsClient = DdFlags.getClient();
            // Skip `setEvaluationContext` call here.

            const details = flagsClient.getBooleanDetails(
                'test-boolean-flag',
                false
            );

            expect(details).toMatchObject({
                value: false,
                reason: 'ERROR',
                errorCode: 'PROVIDER_NOT_READY',
                errorMessage: expect.stringContaining(
                    'The evaluation context is not set'
                )
            });
        });

        it('should return FLAG_NOT_FOUND if flag is missing from context', async () => {
            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'test-user-1',
                attributes: { country: 'US' }
            });

            // 'unknown-flag' is not defined in the __mocks__/react-native.ts
            const details = flagsClient.getBooleanDetails(
                'unknown-flag',
                false
            );

            expect(details).toMatchObject({
                value: false,
                reason: 'ERROR',
                errorCode: 'FLAG_NOT_FOUND'
            });
        });

        it('should return TYPE_MISMATCH when using wrong typed accessor method', async () => {
            // Flag values are mocked in the __mocks__/react-native.ts file.
            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'test-user-1',
                attributes: { country: 'US' }
            });

            // Call getStringDetails on a boolean flag.
            const booleanFlagAsString = flagsClient.getStringDetails(
                'test-boolean-flag',
                'default'
            );
            // Call getBooleanDetails on a string flag.
            const stringFlagAsBoolean = flagsClient.getBooleanDetails(
                'test-string-flag',
                false
            );
            // Call getStringDetails on a number flag.
            const numberFlagAsString = flagsClient.getStringDetails(
                'test-number-flag',
                'default'
            );

            expect(booleanFlagAsString).toMatchObject({
                key: 'test-boolean-flag',
                value: 'default',
                errorCode: 'TYPE_MISMATCH',
                reason: 'ERROR',
                errorMessage: expect.stringContaining('boolean')
            });
            expect(stringFlagAsBoolean).toMatchObject({
                key: 'test-string-flag',
                value: false,
                errorCode: 'TYPE_MISMATCH',
                reason: 'ERROR',
                errorMessage: expect.stringContaining('string')
            });
            expect(numberFlagAsString).toMatchObject({
                key: 'test-number-flag',
                value: 'default',
                errorCode: 'TYPE_MISMATCH',
                reason: 'ERROR',
                errorMessage: expect.stringContaining('number')
            });
        });
    });

    describe('getValue', () => {
        it('should succesfully return flag values', async () => {
            // Flag values are mocked in the __mocks__/react-native.ts file.
            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'test-user-1',
                attributes: { country: 'US' }
            });

            const booleanValue = flagsClient.getBooleanValue(
                'test-boolean-flag',
                false
            );
            const stringValue = flagsClient.getStringValue(
                'test-string-flag',
                'Default value'
            );
            const numberValue = flagsClient.getNumberValue(
                'test-number-flag',
                -2
            );
            const objectValue = flagsClient.getObjectValue('test-object-flag', {
                greeting: 'Default value'
            });

            expect(booleanValue).toBe(true);
            expect(stringValue).toBe('hello world');
            expect(numberValue).toBe(42);
            expect(objectValue).toStrictEqual({
                greeting: 'Greeting from the native side!'
            });
        });

        it('should return the default value when using wrong typed accessor method', async () => {
            // Flag values are mocked in the __mocks__/react-native.ts file.
            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'test-user-1',
                attributes: { country: 'US' }
            });

            // Call getStringValue on a boolean flag.
            const booleanFlagAsString = flagsClient.getStringValue(
                'test-boolean-flag',
                'default'
            );
            // Call getBooleanValue on a string flag.
            const stringFlagAsBoolean = flagsClient.getBooleanValue(
                'test-string-flag',
                false
            );
            // Call getStringValue on a number flag.
            const numberFlagAsString = flagsClient.getStringValue(
                'test-number-flag',
                'default'
            );

            // The default value is returned due to TYPE_MISMATCH.
            expect(booleanFlagAsString).toBe('default');
            expect(stringFlagAsBoolean).toBe(false);
            expect(numberFlagAsString).toBe('default');
        });
    });

    const offlineFlags = {
        'offline-bool': {
            variationType: 'boolean',
            variationValue: true,
            variationKey: 'true',
            allocationKey: 'alloc-1',
            reason: 'STATIC',
            doLog: false,
            extraLogging: {}
        }
    };

    const buildConfig = (
        flags: Record<string, unknown>,
        context?: Record<string, unknown>,
        obfuscated = false
    ) =>
        configurationFromString(
            JSON.stringify({
                version: 1,
                precomputed: {
                    response: JSON.stringify({
                        data: { attributes: { obfuscated, flags } }
                    }),
                    context
                }
            })
        );

    describe('setConfiguration', () => {
        it('retains the loaded snapshot, context and tracking when a candidate evaluator is rejected', () => {
            const client = DdFlags.getClient('transactional-replacement');
            const context = { targetingKey: 'user-1', country: 'US' };
            client.setConfiguration(buildConfig(offlineFlags, context));
            client.setEvaluationContextWithoutFetching({
                targetingKey: 'user-1',
                attributes: { country: 'US' }
            });
            const before = client.getBooleanDetails('offline-bool', false);
            const evaluate = jest.fn();
            expect(
                client.__ddTrySetOfflineEvaluator(() => ({
                    reconcile: () => ({
                        status: 'error',
                        errorCode: 'INVALID_CONTEXT'
                    }),
                    evaluate
                }))
            ).toEqual({ status: 'error', errorCode: 'INVALID_CONTEXT' });

            expect(client.getBooleanDetails('offline-bool', false)).toEqual(
                before
            );
            expect(evaluate).not.toHaveBeenCalled();
            expect(
                NativeModules.DdFlags.trackEvaluation
            ).toHaveBeenLastCalledWith(
                'transactional-replacement',
                'offline-bool',
                expect.objectContaining({
                    value: true,
                    allocationKey: 'alloc-1'
                }),
                'user-1',
                { country: 'US' }
            );
            expect(
                NativeModules.DdFlags.setEvaluationContext
            ).not.toHaveBeenCalled();
        });

        it('serves flags from the configuration without a native fetch', () => {
            const flagsClient = DdFlags.getClient();

            const result = flagsClient.setConfiguration(
                buildConfig(offlineFlags, {
                    targetingKey: 'user-1',
                    country: 'US'
                })
            );

            expect(result).toEqual({ status: 'ready' });
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );
            expect(
                NativeModules.DdFlags.setEvaluationContext
            ).not.toHaveBeenCalled();
        });

        it('serves flags when an explicit matching context was set first', async () => {
            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'user-1',
                attributes: { country: 'US' }
            });

            flagsClient.setConfiguration(
                buildConfig(offlineFlags, {
                    targetingKey: 'user-1',
                    country: 'US'
                })
            );

            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );
        });

        it('errors with INVALID_CONTEXT and serves defaults when an explicit context differs', async () => {
            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'user-1',
                attributes: { country: 'US' }
            });

            const result = flagsClient.setConfiguration(
                buildConfig(offlineFlags, {
                    targetingKey: 'user-2',
                    country: 'US'
                })
            );

            // Offline precomputed is single-subject: a differing context cannot be served, so
            // it is an error and evaluation returns the coded default with INVALID_CONTEXT.
            expect(result).toEqual({
                status: 'error',
                errorCode: 'INVALID_CONTEXT'
            });
            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({
                value: false,
                reason: 'ERROR',
                errorCode: 'INVALID_CONTEXT'
            });
            // No exposure is tracked while serving defaults.
            expect(
                NativeModules.DdFlags.trackEvaluation
            ).not.toHaveBeenCalled();
        });

        it('errors with GENERAL for an empty/unparseable configuration', () => {
            const flagsClient = DdFlags.getClient();

            const result = flagsClient.setConfiguration(
                configurationFromString('garbage')
            );

            expect(result).toEqual({ status: 'error', errorCode: 'GENERAL' });
            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({
                value: false,
                reason: 'ERROR',
                errorCode: 'GENERAL'
            });
        });

        it('errors with GENERAL for an unsupported (obfuscated) configuration', () => {
            const flagsClient = DdFlags.getClient();

            const result = flagsClient.setConfiguration(
                buildConfig(offlineFlags, { targetingKey: 'user-1' }, true)
            );

            expect(result).toEqual({ status: 'error', errorCode: 'GENERAL' });
            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({ errorCode: 'GENERAL' });
        });

        it('errors with GENERAL for a structurally malformed response envelope', () => {
            const flagsClient = DdFlags.getClient();

            // A wire whose precomputed response omits `data.attributes.flags` entirely.
            const wire = JSON.stringify({
                version: 1,
                precomputed: {
                    response: JSON.stringify({ data: { attributes: {} } }),
                    context: { targetingKey: 'user-1' }
                }
            });

            const result = flagsClient.setConfiguration(
                configurationFromString(wire)
            );

            expect(result).toEqual({ status: 'error', errorCode: 'GENERAL' });
            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({ value: false, errorCode: 'GENERAL' });
        });

        it('serves a context-agnostic configuration (no embedded context)', () => {
            const flagsClient = DdFlags.getClient();

            flagsClient.setConfiguration(buildConfig(offlineFlags));

            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );
            expect(
                NativeModules.DdFlags.setEvaluationContext
            ).not.toHaveBeenCalled();
        });

        it('serves the coded default with TYPE_MISMATCH for a primitive-valued object flag', () => {
            const flagsClient = DdFlags.getClient();

            // The decoder accepts any JSON value for an `object` flag, but evaluation requires an
            // object. A primitive value (only possible from a malformed/hand-crafted wire, never a
            // real Datadog config) is therefore served the coded default with TYPE_MISMATCH.
            flagsClient.setConfiguration(
                buildConfig(
                    {
                        'json-primitive': {
                            variationType: 'object',
                            variationValue: 'not-an-object',
                            variationKey: 'primitive',
                            allocationKey: 'alloc-1',
                            reason: 'STATIC',
                            doLog: false,
                            extraLogging: {}
                        }
                    },
                    { targetingKey: 'user-1' }
                )
            );

            expect(
                flagsClient.getObjectDetails('json-primitive', {
                    fallback: true
                })
            ).toMatchObject({
                value: { fallback: true },
                reason: 'ERROR',
                errorCode: 'TYPE_MISMATCH'
            });
        });

        it('replaces a previously loaded configuration', () => {
            const flagsClient = DdFlags.getClient();

            flagsClient.setConfiguration(
                buildConfig(
                    { 'flag-a': offlineFlags['offline-bool'] },
                    { targetingKey: 'user-1' }
                )
            );
            expect(flagsClient.getBooleanValue('flag-a', false)).toBe(true);

            flagsClient.setConfiguration(
                buildConfig(
                    { 'flag-b': offlineFlags['offline-bool'] },
                    { targetingKey: 'user-1' }
                )
            );

            expect(
                flagsClient.getBooleanDetails('flag-a', false)
            ).toMatchObject({ errorCode: 'FLAG_NOT_FOUND' });
            expect(flagsClient.getBooleanValue('flag-b', false)).toBe(true);
        });

        it('replaces a snapshot for one subject with a snapshot for another (no external context)', () => {
            const flagsClient = DdFlags.getClient();

            // Load A for user-1 — no external context is set, so A's embedded context is adopted.
            expect(
                flagsClient.setConfiguration(
                    buildConfig(
                        { 'flag-a': offlineFlags['offline-bool'] },
                        { targetingKey: 'user-1' }
                    )
                )
            ).toEqual({ status: 'ready' });

            // Replace with B for a DIFFERENT subject. Because the app never set an external
            // context, this must adopt B's embedded context and stay ready — not error as a
            // mismatch against A's adopted context.
            expect(
                flagsClient.setConfiguration(
                    buildConfig(
                        { 'flag-b': offlineFlags['offline-bool'] },
                        { targetingKey: 'user-2' }
                    )
                )
            ).toEqual({ status: 'ready' });
            expect(flagsClient.getBooleanValue('flag-b', false)).toBe(true);
            expect(
                flagsClient.getBooleanDetails('flag-a', false)
            ).toMatchObject({ errorCode: 'FLAG_NOT_FOUND' });

            // The exposure must be attributed to B's embedded context (user-2), not A's — a
            // regression that updated the flags but kept A's context would misattribute here.
            expect(NativeModules.DdFlags.trackEvaluation).toHaveBeenCalledWith(
                'default',
                'flag-b',
                expect.any(Object),
                'user-2',
                {}
            );
        });

        it('adopts a subject-bound snapshot loaded after a context-agnostic one (no external context)', () => {
            const flagsClient = DdFlags.getClient();

            flagsClient.setConfiguration(buildConfig(offlineFlags));
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );

            expect(
                flagsClient.setConfiguration(
                    buildConfig(
                        { 'flag-b': offlineFlags['offline-bool'] },
                        { targetingKey: 'user-2' }
                    )
                )
            ).toEqual({ status: 'ready' });
            expect(flagsClient.getBooleanValue('flag-b', false)).toBe(true);
        });

        it('does not resurrect a prior valid snapshot after an invalid replacement', () => {
            const flagsClient = DdFlags.getClient();

            // Valid A.
            flagsClient.setConfiguration(
                buildConfig(offlineFlags, { targetingKey: 'user-1' })
            );
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );

            // Invalid replacement.
            expect(
                flagsClient.setConfiguration(configurationFromString('garbage'))
            ).toEqual({ status: 'error', errorCode: 'GENERAL' });

            // A later context change must NOT promote the invalid load back to ready.
            const afterContextChange = flagsClient.setEvaluationContextWithoutFetching(
                { targetingKey: 'user-1', attributes: {} }
            );
            expect(afterContextChange).toEqual({
                status: 'error',
                errorCode: 'GENERAL'
            });
            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({ value: false, errorCode: 'GENERAL' });

            // A valid replacement recovers.
            expect(
                flagsClient.setConfiguration(
                    buildConfig(offlineFlags, { targetingKey: 'user-1' })
                )
            ).toEqual({ status: 'ready' });
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );
        });

        it('is superseded by a later native fetch', async () => {
            const flagsClient = DdFlags.getClient();
            flagsClient.setConfiguration(
                buildConfig(offlineFlags, {
                    targetingKey: 'user-1',
                    country: 'US'
                })
            );

            // A subsequent explicit context fetch replaces the offline configuration
            // with the native snapshot (mocked in __mocks__/react-native.ts + above).
            await flagsClient.setEvaluationContext({
                targetingKey: 'user-1',
                attributes: { country: 'US' }
            });

            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({ errorCode: 'FLAG_NOT_FOUND' });
            expect(
                flagsClient.getBooleanValue('test-boolean-flag', false)
            ).toBe(true);
        });

        it('drops the offline overlay when entering online mode, serving defaults if the fetch fails', async () => {
            const flagsClient = DdFlags.getClient();
            flagsClient.setConfiguration(
                buildConfig(offlineFlags, { targetingKey: 'user-1' })
            );
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );

            NativeModules.DdFlags.setEvaluationContext.mockRejectedValueOnce(
                new Error('network down')
            );
            await expect(
                flagsClient.setEvaluationContext({
                    targetingKey: 'user-1',
                    attributes: {}
                })
            ).rejects.toThrow('network down');

            // Using one client for both modes is unsupported: the online fetch discards the offline
            // overlay up front and warns, so a failed fetch serves coded defaults rather than the
            // stale offline snapshot.
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                false
            );
            expect(InternalLog.log).toHaveBeenCalledWith(
                expect.stringContaining('online fetch was requested'),
                expect.anything()
            );
        });
    });

    describe('setEvaluationContextWithoutFetching', () => {
        it('reconciles a loaded config against a matching context without fetching', () => {
            const flagsClient = DdFlags.getClient();
            flagsClient.setConfiguration(
                buildConfig(offlineFlags, {
                    targetingKey: 'user-1',
                    country: 'US'
                })
            );

            const result = flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: 'user-1',
                attributes: { country: 'US' }
            });

            expect(result).toEqual({ status: 'ready' });
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );
            expect(
                NativeModules.DdFlags.setEvaluationContext
            ).not.toHaveBeenCalled();
        });

        it('errors with INVALID_CONTEXT on a differing context change, serving defaults', () => {
            const flagsClient = DdFlags.getClient();
            flagsClient.setConfiguration(
                buildConfig(offlineFlags, {
                    targetingKey: 'user-1',
                    country: 'US'
                })
            );

            const result = flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: 'user-2',
                attributes: { country: 'US' }
            });

            expect(result).toEqual({
                status: 'error',
                errorCode: 'INVALID_CONTEXT'
            });
            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({ value: false, errorCode: 'INVALID_CONTEXT' });
            expect(
                NativeModules.DdFlags.setEvaluationContext
            ).not.toHaveBeenCalled();
            // Defaults are served, so no exposure is tracked.
            expect(
                NativeModules.DdFlags.trackEvaluation
            ).not.toHaveBeenCalled();
        });

        it('recovers to ready when a matching context is set after a mismatch', () => {
            const flagsClient = DdFlags.getClient();
            flagsClient.setConfiguration(
                buildConfig(offlineFlags, { targetingKey: 'user-1' })
            );

            flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: 'user-2',
                attributes: {}
            });
            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({ errorCode: 'INVALID_CONTEXT' });

            const recovered = flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: 'user-1',
                attributes: {}
            });

            expect(recovered).toEqual({ status: 'ready' });
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );
        });

        it('returns PROVIDER_NOT_READY (not FLAG_NOT_FOUND) with no configuration loaded', () => {
            const flagsClient = DdFlags.getClient();

            const result = flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: 'user-1',
                attributes: {}
            });

            expect(result).toEqual({
                status: 'error',
                errorCode: 'PROVIDER_NOT_READY'
            });
            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({
                value: false,
                reason: 'ERROR',
                errorCode: 'PROVIDER_NOT_READY'
            });
        });

        it('treats an empty-string targeting key as a real (anonymous) subject that must match', () => {
            const flagsClient = DdFlags.getClient();
            flagsClient.setConfiguration(
                buildConfig(offlineFlags, { targetingKey: 'user-1' })
            );

            // An empty string is a distinct (anonymous) subject, not "no context": it must match the
            // snapshot's subject. Against a user-1 snapshot it does not, so this errors rather than
            // silently serving user-1's flags to an anonymous subject.
            const result = flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: '',
                attributes: {}
            });

            expect(result).toEqual({
                status: 'error',
                errorCode: 'INVALID_CONTEXT'
            });
        });
    });

    describe('resetEvaluationContextWithoutFetching', () => {
        it('re-adopts the embedded context, recovering from a mismatch', () => {
            const flagsClient = DdFlags.getClient();
            flagsClient.setConfiguration(
                buildConfig(offlineFlags, { targetingKey: 'user-1' })
            );

            flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: 'user-2',
                attributes: {}
            });
            expect(
                flagsClient.getBooleanDetails('offline-bool', false)
            ).toMatchObject({ errorCode: 'INVALID_CONTEXT' });

            const result = flagsClient.resetEvaluationContextWithoutFetching();

            expect(result).toEqual({ status: 'ready' });
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );
        });

        it('clears the override so a config loaded after reset adopts its embedded context', () => {
            const flagsClient = DdFlags.getClient();

            // No config yet, an external context is set, then cleared.
            flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: 'user-2',
                attributes: {}
            });
            flagsClient.resetEvaluationContextWithoutFetching();

            // Loading A now adopts A's embedded context (not the stale user-2 override).
            const result = flagsClient.setConfiguration(
                buildConfig(offlineFlags, { targetingKey: 'user-1' })
            );

            expect(result).toEqual({ status: 'ready' });
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );
        });

        it('clears the override after an invalid load so a later valid load is ready', () => {
            const flagsClient = DdFlags.getClient();

            flagsClient.setConfiguration(configurationFromString('garbage'));
            flagsClient.setEvaluationContextWithoutFetching({
                targetingKey: 'user-2',
                attributes: {}
            });
            flagsClient.resetEvaluationContextWithoutFetching();

            const result = flagsClient.setConfiguration(
                buildConfig(offlineFlags, { targetingKey: 'user-1' })
            );

            expect(result).toEqual({ status: 'ready' });
            expect(flagsClient.getBooleanValue('offline-bool', false)).toBe(
                true
            );
        });

        it('returns PROVIDER_NOT_READY with no configuration loaded', () => {
            const flagsClient = DdFlags.getClient();

            expect(
                flagsClient.resetEvaluationContextWithoutFetching()
            ).toEqual({ status: 'error', errorCode: 'PROVIDER_NOT_READY' });
        });
    });

    describe('serial id', () => {
        const trackedFlag = () =>
            (NativeModules.DdFlags.trackEvaluation as jest.Mock).mock
                .calls[0][2];

        it('hands the serial id to native exposure tracking on the offline path', () => {
            const flagsClient = DdFlags.getClient();

            flagsClient.setConfiguration(
                buildConfig({
                    'offline-bool': {
                        ...offlineFlags['offline-bool'],
                        serialId: 340132
                    }
                })
            );
            flagsClient.getBooleanValue('offline-bool', false);

            expect(trackedFlag().serialId).toBe('340132');
        });

        it('hands serial id 0 to native exposure tracking', () => {
            const flagsClient = DdFlags.getClient();

            flagsClient.setConfiguration(
                buildConfig({
                    'offline-bool': {
                        ...offlineFlags['offline-bool'],
                        serialId: 0
                    }
                })
            );
            flagsClient.getBooleanValue('offline-bool', false);

            expect(trackedFlag().serialId).toBe('0');
        });

        it('sends no serial id key when the configuration carries none', () => {
            const flagsClient = DdFlags.getClient();

            flagsClient.setConfiguration(buildConfig(offlineFlags));
            flagsClient.getBooleanValue('offline-bool', false);

            expect(JSON.stringify(trackedFlag())).not.toContain('serialId');
        });

        it('passes through the serial id from a native snapshot on the online path', async () => {
            // The native snapshot is cached verbatim, so a field the bridge adds reaches
            // trackEvaluation without the JS layer naming it.
            jest.spyOn(
                NativeModules.DdFlags,
                'setEvaluationContext'
            ).mockResolvedValueOnce({
                'test-boolean-flag': {
                    key: 'test-boolean-flag',
                    value: true,
                    allocationKey: '',
                    variationKey: 'true',
                    reason: 'STATIC',
                    doLog: true,
                    variationType: '',
                    variationValue: '',
                    extraLogging: {},
                    serialId: '340132'
                }
            });

            const flagsClient = DdFlags.getClient();
            await flagsClient.setEvaluationContext({
                targetingKey: 'user-1',
                attributes: {}
            });
            flagsClient.getBooleanValue('test-boolean-flag', false);

            expect(trackedFlag().serialId).toBe('340132');
        });
    });
});
