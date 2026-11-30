/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import {
    DdSdkReactNative,
    TrackingConsent
} from '@datadog/mobile-react-native-vega';

import { action } from '../../app/types';
import type { ActionSet } from '../../app/types';

let consent = TrackingConsent.GRANTED;
export const currentConsent = () => consent;
export async function setConsent(value: TrackingConsent): Promise<void> {
    await DdSdkReactNative.setTrackingConsent(value);
    consent = value;
}

export const createConsentActions = (): ActionSet => ({
    actions: [
        action(
            'consent-pending',
            'Set consent: pending',
            () => setConsent(TrackingConsent.PENDING),
            'Pending: new events are stored pending consent'
        ),
        action(
            'consent-granted',
            'Set consent: granted',
            () => setConsent(TrackingConsent.GRANTED),
            'Granted: uploads are allowed'
        ),
        action(
            'consent-denied',
            'Set consent: not granted',
            () => setConsent(TrackingConsent.NOT_GRANTED),
            'Not granted: collection stops and pending data is removed'
        ),
        {
            ...action(
                'clear-data',
                'Clear pending data',
                () => DdSdkReactNative.clearAllData(),
                'clearAllData() requested. With C++ 0.10.0, granted-consent batches remain eligible for upload.'
            ),
            destructive: true
        }
    ]
});
