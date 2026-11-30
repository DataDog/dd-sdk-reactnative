/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import {
    enableFreeze,
    enableScreens
} from '@amazon-devices/react-native-screens';
import { NavigationContainer } from '@amazon-devices/react-navigation__native';
import { createStackNavigator } from '@amazon-devices/react-navigation__stack';
import { DatadogProvider } from '@datadog/mobile-react-native-vega';
import { ScrollView, Text } from 'react-native';
import React from 'react';

import { TVButton } from '../components/TVButton';
import { setupSummary } from '../features/about/actions';
import { colors } from '../theme';

import { HomeScreen } from './HomeScreen';
import { configuration } from './configuration';

const Stack = createStackNavigator();
enableScreens();
enableFreeze();

export function AppNavigator() {
    return (
        <NavigationContainer>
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
                <Stack.Screen name="About">
                    {({ navigation }) => (
                        <ScrollView contentContainerStyle={{ padding: 64 }}>
                            <Text style={{ color: colors.text, fontSize: 36 }}>
                                About &amp; Setup
                            </Text>
                            <Text
                                style={{
                                    color: colors.textSecondary,
                                    fontSize: 22,
                                    marginVertical: 24
                                }}
                            >
                                {setupSummary}
                            </Text>
                            <TVButton
                                label="Back to Home"
                                testID="back-home"
                                preferredFocus
                                onPress={() => navigation.goBack()}
                            />
                        </ScrollView>
                    )}
                </Stack.Screen>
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
