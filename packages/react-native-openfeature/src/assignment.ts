/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import type { TrackingAssignment } from '@datadog/mobile-react-native/internal/flags';
import type { FlagMetadata } from '@openfeature/web-sdk';

// OpenFeature copies the resolution, but passes its metadata object unchanged to finally hooks.
const captured = new WeakMap<
    FlagMetadata,
    {
        assignment: TrackingAssignment;
        nativeTracked: boolean;
    }
>();

// A failing after-hook replaces the resolution (including metadata) after native-backed reads already tracked it.
export const nativeReads = new WeakSet<object>();

export function rememberAssignment(
    metadata: FlagMetadata,
    assignment: TrackingAssignment,
    nativeTracked: boolean
): void {
    captured.set(metadata, { assignment, nativeTracked });
}

export const capturedAssignment = (metadata?: FlagMetadata) =>
    metadata && captured.get(metadata);
