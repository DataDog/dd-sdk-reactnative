/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import vega from '@datadog/mobile-react-native-vega/package.json';
import { DdRum } from '@datadog/mobile-react-native-vega';
import core from '@datadog/mobile-react-native/package.json';
import runtime from 'react-native/package.json';
import { Platform } from 'react-native';

import type { ActionSet } from '../../app/types';
import { currentConsent } from '../consent/actions';

export const setupSummary = `Vega SDK ${vega.version} · core ${core.version}\nReact Native ${runtime.version} · ${Platform.OS}\nRUM: views, interactions, resources, JavaScript errors and native crashes\nLogs: RUM correlation enabled\nRequests: httpbin.org is configured as a first-party host\nTracing product APIs, WebView and session replay are not demonstrated.\nclearAllData() clears pending-consent batches only with C++ 0.10.0.\nCustom timings, view loading time, feature flag evaluations and SDK telemetry are compatibility no-ops.`;

export const createAboutActions = (): ActionSet => ({
    actions: [
        {
            id: 'consent-status',
            label: 'Show consent selected in this app',
            run: async () => `Consent: ${currentConsent()}`
        },
        {
            id: 'session-id',
            label: 'Get current session ID',
            run: async () =>
                (await DdRum.getCurrentSessionId()) ||
                'Session ID is not exposed by this Vega bridge. This does not indicate whether a session is active.'
        }
    ]
});
