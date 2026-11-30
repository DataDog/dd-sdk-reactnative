/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

jest.mock('@amazon-devices/react-native-kepler', () => ({
    TVFocusGuideView: require('react-native').View
}));
jest.mock('@amazon-devices/react-navigation__native', () => ({
    useFocusEffect: effect => require('react').useEffect(effect, [effect])
}));
