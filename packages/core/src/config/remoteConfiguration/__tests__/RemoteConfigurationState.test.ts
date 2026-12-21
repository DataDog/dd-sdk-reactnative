/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { NativeModules } from 'react-native';

import { InternalLog } from '../../../InternalLog';
import { DdSdk } from '../../../sdk/DdSdk';
import {
    getRemoteConfigurationSnapshot,
    getRemoteConfigurationState,
    setRemoteConfigurationApplied
} from '../RemoteConfigurationState';

const STATE_SYMBOL = Symbol.for('com.datadog.reactnative.remoteConfiguration');
const g = (globalThis as unknown) as Record<PropertyKey, unknown>;
const getConstantsMock = NativeModules.DdSdk.getConstants as jest.Mock;

const mockConstants = (constants: unknown) => {
    getConstantsMock.mockImplementation(() => constants);
};

const validDocument = {
    id: 'rc-id',
    site: 'us1',
    nativeApplied: null,
    rum: { trackResources: false, telemetrySampleRate: 100 },
    sessionReplay: { replaySampleRate: 10 }
};

describe('RemoteConfigurationState', () => {
    beforeEach(() => {
        delete g[STATE_SYMBOL];
        getConstantsMock.mockReset();
        mockConstants({});
    });

    afterEach(() => {
        delete g[STATE_SYMBOL];
        getConstantsMock.mockReset();
        mockConstants({});
        jest.restoreAllMocks();
    });

    it('returns a null snapshot when the constants have no document (iOS)', () => {
        expect(getRemoteConfigurationSnapshot()).toBeNull();
        expect(getRemoteConfigurationState().applied).toBeNull();
    });

    it('returns a null snapshot when the document is null (Android)', () => {
        mockConstants({ remoteConfiguration: null });

        expect(getRemoteConfigurationSnapshot()).toBeNull();
    });

    it('parses a valid document', () => {
        mockConstants({ remoteConfiguration: JSON.stringify(validDocument) });

        expect(getRemoteConfigurationSnapshot()).toEqual(validDocument);
    });

    it.each([
        [true, true],
        [false, false],
        [undefined, null],
        ['true', null],
        [1, null]
    ])('reads nativeApplied %p as %p', (nativeApplied, expected) => {
        mockConstants({
            remoteConfiguration: JSON.stringify({
                ...validDocument,
                nativeApplied
            })
        });

        expect(getRemoteConfigurationSnapshot()?.nativeApplied).toBe(expected);
    });

    it.each(['', 42, {}])(
        'returns a null snapshot without logging when the document is %p',
        remoteConfiguration => {
            const logSpy = jest.spyOn(InternalLog, 'log');
            mockConstants({ remoteConfiguration });

            expect(getRemoteConfigurationSnapshot()).toBeNull();
            expect(logSpy).not.toHaveBeenCalled();
        }
    );

    it.each([
        ['not JSON', '{'],
        ['null', 'null'],
        ['an array', '[]'],
        ['a number', '42'],
        ['missing id', JSON.stringify({ ...validDocument, id: undefined })],
        ['empty id', JSON.stringify({ ...validDocument, id: '' })],
        ['blank id', JSON.stringify({ ...validDocument, id: ' \t\n' })],
        ['non-string site', JSON.stringify({ ...validDocument, site: 1 })],
        ['unknown site', JSON.stringify({ ...validDocument, site: 'us6' })],
        ['uppercase site', JSON.stringify({ ...validDocument, site: 'US1' })],
        ['alias site', JSON.stringify({ ...validDocument, site: 'us' })],
        [
            'unknown site with nativeApplied',
            JSON.stringify({
                ...validDocument,
                site: 'staging',
                nativeApplied: true
            })
        ]
    ])(
        'returns a null snapshot and warns when the document is %s',
        (_, remoteConfiguration) => {
            const logSpy = jest.spyOn(InternalLog, 'log');
            mockConstants({ remoteConfiguration });

            expect(getRemoteConfigurationSnapshot()).toBeNull();
            expect(logSpy).toHaveBeenCalledTimes(1);
        }
    );

    it.each(['x', [], null])(
        'drops sections that are not objects (%p)',
        section => {
            mockConstants({
                remoteConfiguration: JSON.stringify({
                    ...validDocument,
                    rum: section,
                    sessionReplay: section
                })
            });

            expect(getRemoteConfigurationSnapshot()).toEqual({
                id: 'rc-id',
                site: 'us1',
                nativeApplied: null
            });
        }
    );

    it('returns a null snapshot when getConstants throws', () => {
        getConstantsMock.mockImplementation(() => {
            throw new Error('native error');
        });

        expect(getRemoteConfigurationSnapshot()).toBeNull();
    });

    it('returns a null snapshot when the wrapper throws', () => {
        jest.spyOn(DdSdk, 'getConstants').mockImplementation(() => {
            throw new TypeError('Cannot read property of null');
        });

        expect(getRemoteConfigurationSnapshot()).toBeNull();
    });

    it('reads the constants once per process', () => {
        mockConstants({ remoteConfiguration: JSON.stringify(validDocument) });

        const first = getRemoteConfigurationSnapshot();
        getRemoteConfigurationSnapshot();
        getRemoteConfigurationState();

        expect(getRemoteConfigurationSnapshot()).toBe(first);
        expect(getConstantsMock).toHaveBeenCalledTimes(1);
    });

    it('reads the constants once even when the first read fails', () => {
        mockConstants({ remoteConfiguration: '{' });

        getRemoteConfigurationSnapshot();
        getRemoteConfigurationSnapshot();

        expect(getConstantsMock).toHaveBeenCalledTimes(1);
    });

    it('stores the state on globalThis', () => {
        mockConstants({ remoteConfiguration: JSON.stringify(validDocument) });

        const state = getRemoteConfigurationState();

        expect(g[STATE_SYMBOL]).toBe(state);
        expect(state).toEqual({ applied: null, snapshot: validDocument });
    });

    it('reuses a state created by another copy of the module', () => {
        const existing = { applied: true, snapshot: validDocument };
        g[STATE_SYMBOL] = existing;

        expect(getRemoteConfigurationState()).toBe(existing);
        expect(getConstantsMock).not.toHaveBeenCalled();
    });

    it('updates applied on the shared state', () => {
        setRemoteConfigurationApplied(true);
        expect((g[STATE_SYMBOL] as { applied: unknown }).applied).toBe(true);

        setRemoteConfigurationApplied(false);
        expect(getRemoteConfigurationState().applied).toBe(false);

        setRemoteConfigurationApplied(null);
        expect(getRemoteConfigurationState().applied).toBeNull();
    });
});
