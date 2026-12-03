/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { InternalLog } from '../InternalLog';
import { SdkVerbosity } from '../config/types/SdkVerbosity';
import { getGlobalInstance } from '../utils/singletonUtils';

export interface SnapshotFeature {
    key: string;
    value: string | number | boolean;
    destinations: string[];
}

export interface TrackingAssignment {
    allocationKey: string;
    variationKey: string;
    doLog: boolean;
    serialId?: string;
    features?: SnapshotFeature[];
}

const warnedRoutes = new Set<string>();
const knownRoutes = new Set(['EXPOSURE', 'EVALUATION', 'HOOK']);

export function assignmentExtras(
    input: {
        serialId?: unknown;
        features?: unknown;
    },
    warnUnknown = true
): Pick<TrackingAssignment, 'serialId' | 'features'> {
    const extras: Pick<TrackingAssignment, 'serialId' | 'features'> = {};
    if (
        (typeof input.serialId === 'number' &&
            Number.isSafeInteger(input.serialId)) ||
        (typeof input.serialId === 'string' && /^-?\d+$/.test(input.serialId))
    ) {
        extras.serialId = String(input.serialId);
    }
    if (!Array.isArray(input.features)) {
        return extras;
    }
    const seen = new Set<string>();
    for (const feature of input.features) {
        if (
            !feature ||
            typeof feature.key !== 'string' ||
            !feature.key ||
            seen.has(feature.key) ||
            !Array.isArray(feature.destinations)
        ) {
            continue;
        }
        const { key, value } = feature;
        if (
            typeof value !== 'string' &&
            typeof value !== 'boolean' &&
            !(typeof value === 'number' && Number.isFinite(value))
        ) {
            continue;
        }
        const destinations = feature.destinations.filter((route: unknown) => {
            if (typeof route !== 'string' || !route) {
                return false;
            }
            if (
                warnUnknown &&
                !knownRoutes.has(route) &&
                warnedRoutes.size < 64 &&
                !warnedRoutes.has(route)
            ) {
                warnedRoutes.add(route);
                InternalLog.log(
                    `Unknown flag feature destination: ${route}`,
                    SdkVerbosity.WARN
                );
            }
            return true;
        });
        if (destinations.length) {
            seen.add(key);
            (extras.features ??= []).push({ key, value, destinations });
        }
    }
    return extras;
}

export const assignmentsByDetails = getGlobalInstance(
    'com.datadog.reactnative.flags.assignmentsByDetails',
    () => new WeakMap<object, TrackingAssignment>()
);
