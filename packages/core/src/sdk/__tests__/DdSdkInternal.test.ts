/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import validFixture from './__fixtures__/remoteConfiguration/valid.json';

const getConstantsWith = (nativeModule: unknown) => {
    let constants: unknown;
    jest.isolateModules(() => {
        // eslint-disable-next-line global-require, @typescript-eslint/no-var-requires
        const { TurboModuleRegistry } = require('react-native');
        jest.spyOn(TurboModuleRegistry, 'get').mockReturnValue(nativeModule);
        // eslint-disable-next-line global-require, @typescript-eslint/no-var-requires
        const { DdSdkWrapper } = require('../DdSdkInternal');
        constants = new DdSdkWrapper().getConstants();
    });
    return constants;
};

describe('DdSdkWrapper.getConstants', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('returns an empty object when the native module is missing', () => {
        expect(getConstantsWith(null)).toEqual({});
    });

    it('returns an empty object when the native module has no getConstants', () => {
        expect(getConstantsWith({})).toEqual({});
    });

    it('returns an empty object when native getConstants throws', () => {
        expect(
            getConstantsWith({
                getConstants: () => {
                    throw new Error('unrecognized selector');
                }
            })
        ).toEqual({});
    });

    it.each([undefined, null, 'constants', []])(
        'returns an empty object when native getConstants returns %p',
        value => {
            expect(getConstantsWith({ getConstants: () => value })).toEqual({});
        }
    );

    it.each([{}, { remoteConfiguration: null }])(
        'returns the native constants %p unchanged',
        nativeConstants => {
            expect(
                getConstantsWith({ getConstants: () => nativeConstants })
            ).toEqual(nativeConstants);
        }
    );

    it('returns the stored remote configuration string unchanged', () => {
        const remoteConfiguration = JSON.stringify({
            id: 'fake-rc-id',
            site: 'us1',
            nativeApplied: null,
            ...validFixture.expected
        });

        expect(
            getConstantsWith({ getConstants: () => ({ remoteConfiguration }) })
        ).toEqual({ remoteConfiguration });
    });
});
