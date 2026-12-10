/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import {
    enableFreeze,
    enableScreens
} from '@amazon-devices/react-native-screens';
import {
    NavigationContainer,
    useNavigationContainerRef
} from '@amazon-devices/react-navigation__native';
import { createStackNavigator } from '@amazon-devices/react-navigation__stack';
import { DatadogProvider } from '@datadog/mobile-react-native-vega';
import { DdRumReactNavigationTracking } from '@datadog/mobile-react-navigation';
import React, { useEffect } from 'react';

import { FeatureScreen } from '../components/FeatureScreen';
import { colors } from '../theme';

import { HomeScreen } from './HomeScreen';
import { configuration } from './configuration';
import { features, viewName } from './features';

const Stack = createStackNavigator();
enableScreens();
enableFreeze();

export function AppNavigator() {
    const navigationRef = useNavigationContainerRef();
    useEffect(
        () => () => {
            if (navigationRef.current) {
                DdRumReactNavigationTracking.stopTrackingViews(
                    navigationRef.current
                );
            }
        },
        [navigationRef]
    );

    return (
        <NavigationContainer
            ref={navigationRef}
            onReady={() => {
                if (navigationRef.current) {
                    DdRumReactNavigationTracking.startTrackingViews(
                        navigationRef.current,
                        {
                            viewNamePredicate: route =>
                                viewName(
                                    features.find(
                                        feature => feature.name === route.name
                                    )?.title ?? route.name
                                )
                        }
                    );
                }
            }}
        >
            <Stack.Navigator
                initialRouteName="Home"
                screenOptions={{
                    animationEnabled: false,
                    headerShown: false,
                    cardStyle: { backgroundColor: colors.background }
                }}
            >
                <Stack.Screen name="Home">
                    {({ navigation }) => (
                        <HomeScreen
                            onNavigate={name => navigation.navigate(name)}
                        />
                    )}
                </Stack.Screen>
                {features.map(feature => (
                    <Stack.Screen key={feature.name} name={feature.name}>
                        {({ navigation, route }) => (
                            <FeatureScreen
                                feature={feature}
                                viewKey={route.key}
                                onBack={() => navigation.goBack()}
                            />
                        )}
                    </Stack.Screen>
                ))}
            </Stack.Navigator>
        </NavigationContainer>
    );
}

export function App() {
    return (
        <DatadogProvider configuration={configuration}>
            <AppNavigator />
        </DatadogProvider>
    );
}
