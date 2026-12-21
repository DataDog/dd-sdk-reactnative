/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { InternalLog } from '../../InternalLog';
import type { DdNativeSdkConstants } from '../../nativeModulesTypes';
import { DdSdk } from '../../sdk/DdSdk';
import { getGlobalInstance } from '../../utils/singletonUtils';
import { SdkVerbosity } from '../types/SdkVerbosity';

import { isNormalizedSite } from './normalizeSite';
import type { RemoteConfigurationValues } from './types';

const REMOTE_CONFIGURATION_MODULE =
    'com.datadog.reactnative.remoteConfiguration';

/**
 * Shared on globalThis so that Session Replay can read it without importing core.
 */
export type RemoteConfigurationState = {
    applied: boolean | null;
    snapshot: RemoteConfigurationValues | null;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const warn = (message: string) => {
    try {
        InternalLog.log(message, SdkVerbosity.WARN);
    } catch (_) {
        // Logging must never break the SDK.
    }
};

const readSnapshot = (): RemoteConfigurationValues | null => {
    try {
        const constants: DdNativeSdkConstants = DdSdk.getConstants();
        const document = constants.remoteConfiguration;
        if (typeof document !== 'string' || document === '') {
            return null;
        }

        const parsed: unknown = JSON.parse(document);
        if (
            !isObject(parsed) ||
            typeof parsed.id !== 'string' ||
            parsed.id.trim() === '' ||
            !isNormalizedSite(parsed.site)
        ) {
            warn('Ignoring an invalid Remote Configuration snapshot.');
            return null;
        }

        const snapshot: {
            -readonly [K in keyof RemoteConfigurationValues]: RemoteConfigurationValues[K];
        } = {
            id: parsed.id,
            site: parsed.site,
            nativeApplied:
                typeof parsed.nativeApplied === 'boolean'
                    ? parsed.nativeApplied
                    : null
        };
        if (isObject(parsed.rum)) {
            snapshot.rum = parsed.rum;
        }
        if (isObject(parsed.sessionReplay)) {
            snapshot.sessionReplay = parsed.sessionReplay;
        }
        return snapshot;
    } catch (error) {
        warn(`Unable to read the Remote Configuration snapshot: ${error}`);
        return null;
    }
};

/**
 * Returns the shared Remote Configuration state.
 * The first call reads the native constants, once per process.
 */
export const getRemoteConfigurationState = (): RemoteConfigurationState =>
    getGlobalInstance<RemoteConfigurationState>(
        REMOTE_CONFIGURATION_MODULE,
        () => ({ applied: null, snapshot: readSnapshot() })
    );

export const getRemoteConfigurationSnapshot = (): RemoteConfigurationValues | null =>
    getRemoteConfigurationState().snapshot;

export const setRemoteConfigurationApplied = (
    applied: boolean | null
): void => {
    getRemoteConfigurationState().applied = applied;
};
