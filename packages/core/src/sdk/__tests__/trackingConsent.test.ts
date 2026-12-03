/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { TrackingConsent } from '../../config/types/TrackingConsent';
import {
    hasGrantedTrackingConsent,
    withTrackingConsent
} from '../trackingConsent';

it('fails closed on startup, revocation, failed changes and a stale grant acknowledgement', async () => {
    expect(hasGrantedTrackingConsent()).toBe(false);
    await withTrackingConsent(TrackingConsent.GRANTED, async () => {});
    expect(hasGrantedTrackingConsent()).toBe(true);
    let acknowledge!: () => void;
    const grant = withTrackingConsent(
        TrackingConsent.GRANTED,
        () =>
            new Promise<void>(resolve => {
                acknowledge = resolve;
            })
    );
    const revoke = withTrackingConsent(TrackingConsent.PENDING, async () => {});
    expect(hasGrantedTrackingConsent()).toBe(false);
    await revoke;
    acknowledge();
    await grant;
    expect(hasGrantedTrackingConsent()).toBe(false);
    await expect(
        withTrackingConsent(TrackingConsent.GRANTED, async () => {
            throw new Error('unavailable');
        })
    ).rejects.toThrow('unavailable');
    expect(hasGrantedTrackingConsent()).toBe(false);
});
