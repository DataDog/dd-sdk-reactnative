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
    ])
}));

jest.mock('@amazon-devices/react-native-kepler', () => ({
    TVFocusGuideView: require('react-native').View
}));
jest.mock('@amazon-devices/react-navigation__native', () => ({
    useFocusEffect: effect => require('react').useEffect(effect, [effect])
}));
