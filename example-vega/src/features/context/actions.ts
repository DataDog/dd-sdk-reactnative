/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import {
    DdSdkReactNative,
    DdRum,
    DdLogs,
    RumActionType
} from '@datadog/mobile-react-native-vega';

import { action } from '../../app/types';
import type { ActionSet } from '../../app/types';

const attributes = { 'vega.example.batch': true, 'vega.example.number': 42 };
const emitContext = async () => {
    await DdRum.addAction(RumActionType.CUSTOM, 'Context updated', {
        source: 'context-example'
    });
    await DdLogs.info('Vega context updated', { source: 'context-example' });
};
const updateContext = async (update: () => Promise<void>) => {
    await update();
    await emitContext();
};

export const createContextActions = (): ActionSet => ({
    actions: [
        action('add-attribute', 'Add global attribute', () =>
            DdSdkReactNative.addAttribute('vega.example.single', 'added')
        ),
        action('remove-attribute', 'Remove global attribute', () =>
            DdSdkReactNative.removeAttribute('vega.example.single')
        ),
        action('add-attributes', 'Add global attributes', () =>
            DdSdkReactNative.addAttributes(attributes)
        ),
        action('remove-attributes', 'Remove global attributes', () =>
            DdSdkReactNative.removeAttributes(Object.keys(attributes))
        ),
        action('set-user', 'Set user details', () =>
            updateContext(() =>
                DdSdkReactNative.setUserInfo({
                    id: 'example-user',
                    name: 'Example User',
                    email: 'user@example.com',
                    extraInfo: { plan: 'beta' }
                })
            )
        ),
        action('update-user', 'Add user extra info', () =>
            updateContext(() =>
                DdSdkReactNative.addUserExtraInfo({ role: 'tester' })
            )
        ),
        action('clear-user', 'Clear user details', () =>
            updateContext(() => DdSdkReactNative.clearUserInfo())
        ),
        action('set-account', 'Set account details', () =>
            updateContext(() =>
                DdSdkReactNative.setAccountInfo({
                    id: 'example-account',
                    name: 'Example Account',
                    extraInfo: { tier: 'beta' }
                })
            )
        ),
        action('update-account', 'Add account extra info', () =>
            updateContext(() =>
                DdSdkReactNative.addAccountExtraInfo({ region: 'test' })
            )
        ),
        action('clear-account', 'Clear account details', () =>
            updateContext(() => DdSdkReactNative.clearAccountInfo())
        )
    ]
});
