/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { TrackingConsent } from '../config/types/TrackingConsent';
import { getGlobalInstance } from '../utils/singletonUtils';

const mirror = getGlobalInstance('datadog.rn.trackingConsent', () => ({
    granted: false,
    revision: 0
}));

export const hasGrantedTrackingConsent = (): boolean => mirror.granted;

// Revocation takes effect immediately. A late grant acknowledgement must never undo a newer request.
export async function withTrackingConsent(
    consent: TrackingConsent,
    submit: () => Promise<unknown>
): Promise<void> {
    const revision = ++mirror.revision;
    mirror.granted = false;
    await submit();
    if (mirror.revision === revision) {
        mirror.granted = consent === TrackingConsent.GRANTED;
    }
}
