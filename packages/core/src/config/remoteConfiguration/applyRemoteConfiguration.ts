/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { InternalLog } from '../../InternalLog';
import { SdkVerbosity } from '../types/SdkVerbosity';
import { VitalsUpdateFrequency } from '../types/VitalsUpdateFrequency';

import { normalizeSite } from './normalizeSite';
import type {
    RemoteConfigurationRumValues,
    RemoteConfigurationValues
} from './types';

type MergeableConfiguration = {
    rumConfiguration?: object;
    additionalConfiguration?: { [k: string]: any };
};

const RUM_VALUE_TYPES: {
    [K in keyof Required<RemoteConfigurationRumValues>]:
        | 'boolean'
        | 'number'
        | 'vitalsUpdateFrequency';
} = {
    telemetrySampleRate: 'number',
    trackInteractions: 'boolean',
    trackResources: 'boolean',
    trackErrors: 'boolean',
    trackFrustrations: 'boolean',
    trackBackgroundEvents: 'boolean',
    nativeCrashReportEnabled: 'boolean',
    trackNonFatalAnrs: 'boolean',
    trackWatchdogTerminations: 'boolean',
    trackMemoryWarnings: 'boolean',
    longTaskThresholdMs: 'number',
    nativeLongTaskThresholdMs: 'number',
    appHangThreshold: 'number',
    vitalsUpdateFrequency: 'vitalsUpdateFrequency'
};

const VITALS_UPDATE_FREQUENCIES: unknown[] = Object.values(
    VitalsUpdateFrequency
);

const hasOwn = (object: object, key: string): boolean =>
    Object.prototype.hasOwnProperty.call(object, key);

// Defines properties instead of assigning them, so no setter runs on the copy.
const defineValue = (target: object, key: string, value: unknown) => {
    Object.defineProperty(target, key, {
        value,
        writable: true,
        enumerable: true,
        configurable: true
    });
};

export const cloneWithPrototype = <T extends object>(source: T): T => {
    const copy = Object.create(Object.getPrototypeOf(source));
    for (const key of Object.keys(source)) {
        defineValue(copy, key, (source as Record<string, unknown>)[key]);
    }
    return copy;
};

const isAllowedRumValue = (key: string, value: unknown): boolean => {
    switch ((RUM_VALUE_TYPES as Record<string, string>)[key]) {
        case 'boolean':
            return typeof value === 'boolean';
        case 'number':
            return typeof value === 'number';
        case 'vitalsUpdateFrequency':
            return VITALS_UPDATE_FREQUENCIES.includes(value);
        default:
            return false;
    }
};

/**
 * Whether the snapshot was fetched for the configured RC ID and site.
 */
export const matchesConfiguration = (
    snapshot: RemoteConfigurationValues,
    rcId: unknown,
    site: unknown
): boolean =>
    typeof rcId === 'string' &&
    rcId.trim() !== '' &&
    rcId === snapshot.id &&
    normalizeSite(site) === snapshot.site;

/**
 * Overlays the snapshot RUM values on a copy of the configuration.
 * Returns `local` itself only when there is no snapshot or the merge failed.
 * Never mutates `local`.
 */
export const applyRemoteConfiguration = <T extends MergeableConfiguration>(
    local: T,
    snapshot: RemoteConfigurationValues | null
): T => {
    if (!snapshot) {
        return local;
    }
    try {
        const copy = cloneWithPrototype(local);

        const remoteRum = snapshot.rum;
        if (
            typeof local.rumConfiguration === 'object' &&
            local.rumConfiguration !== null
        ) {
            const rumCopy = cloneWithPrototype(local.rumConfiguration);
            if (typeof remoteRum === 'object' && remoteRum !== null) {
                for (const key of Object.keys(RUM_VALUE_TYPES)) {
                    if (!hasOwn(remoteRum, key)) {
                        continue;
                    }
                    const value = (remoteRum as Record<string, unknown>)[key];
                    if (isAllowedRumValue(key, value)) {
                        defineValue(rumCopy, key, value);
                    }
                }
            }
            defineValue(copy, 'rumConfiguration', rumCopy);
        }

        if (
            typeof local.additionalConfiguration === 'object' &&
            local.additionalConfiguration !== null
        ) {
            defineValue(copy, 'additionalConfiguration', {
                ...local.additionalConfiguration
            });
        }

        return copy;
    } catch (error) {
        try {
            InternalLog.log(
                `Unable to apply the Remote Configuration: ${error}`,
                SdkVerbosity.WARN
            );
        } catch (_) {
            // Logging must never break the SDK.
        }
        return local;
    }
};
