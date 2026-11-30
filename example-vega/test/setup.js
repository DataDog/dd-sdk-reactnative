/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

const mockMethods = names =>
    Object.fromEntries(
        names.map(name => [name, jest.fn(async () => undefined)])
    );

jest.mock('@datadog/mobile-react-native-vega', () => ({
    DdSdkReactNative: mockMethods([
        'addAttribute',
        'removeAttribute',
        'addAttributes',
        'removeAttributes',
        'setUserInfo',
        'addUserExtraInfo',
        'clearUserInfo',
        'setAccountInfo',
        'addAccountExtraInfo',
        'clearAccountInfo',
        'setTrackingConsent',
        'clearAllData'
    ]),
    DdRum: mockMethods([
        'startView',
        'stopView',
        'addViewAttribute',
        'removeViewAttribute',
        'addViewAttributes',
        'removeViewAttributes',
        'addTiming',
        'addViewLoadingTime',
        'reportAppFullyDisplayed',
        'stopSession',
        'startAction',
        'stopAction',
        'addAction',
        'startFeatureOperation',
        'succeedFeatureOperation',
        'failFeatureOperation',
        'startResource',
        'stopResource',
        'addError',
        'getCurrentSessionId'
    ]),
    DdLogs: mockMethods(['debug', 'info', 'warn', 'error']),
    TrackingConsent: {
        GRANTED: 'granted',
        PENDING: 'pending',
        NOT_GRANTED: 'not_granted'
    },
    RumActionType: { CUSTOM: 'custom', TAP: 'tap' },
    FeatureOperationFailure: { ERROR: 'error' },
    ErrorSource: { CUSTOM: 'custom' }
}));

jest.mock('@example-vega/native-crash-module', () => ({
    VegaSampleCrash: { crashForTesting: jest.fn(async () => undefined) }
}));
jest.mock('@amazon-devices/react-native-kepler', () => ({
    TVFocusGuideView: require('react-native').View
}));
jest.mock('@amazon-devices/react-navigation__native', () => ({
    useFocusEffect: effect => require('react').useEffect(effect, [effect])
}));
