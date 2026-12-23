/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { TVFocusGuideView } from '@amazon-devices/react-native-kepler';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import React from 'react';

import logo from '../assets/vega.png';
import { TVButton } from '../components/TVButton';
import { colors } from '../theme';

import { features } from './features';

type Props = { onNavigate: (name: string) => void };

export function HomeScreen({ onNavigate }: Props) {
    return (
        <ScrollView
            style={styles.screen}
            contentContainerStyle={styles.content}
        >
            <View style={styles.header}>
                <Image source={logo} style={styles.logo} resizeMode="contain" />
                <View>
                    <Text style={styles.title}>Datadog SDK</Text>
                    <Text style={styles.subtitle}>
                        Vega OS · Choose a feature to explore
                    </Text>
                </View>
            </View>
            <TVFocusGuideView autoFocus style={styles.menu}>
                {features.map((feature, index) => (
                    <View key={feature.name} style={styles.card}>
                        <TVButton
                            label={feature.title}
                            detail={
                                feature.name === 'About'
                                    ? 'SDK versions, enabled features and limitations'
                                    : feature.description
                            }
                            testID={`open-${feature.name}`}
                            preferredFocus={index === 0}
                            onPress={() => onNavigate(feature.name)}
                        />
                    </View>
                ))}
            </TVFocusGuideView>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { padding: 54, paddingHorizontal: 72 },
    header: { flexDirection: 'row', alignItems: 'center', marginBottom: 30 },
    logo: { width: 120, height: 85, marginRight: 28 },
    title: { color: colors.text, fontSize: 46, fontWeight: 'bold' },
    subtitle: { color: colors.textSecondary, fontSize: 24, marginTop: 8 },
    menu: { flexDirection: 'row', flexWrap: 'wrap' },
    card: { width: '33.33%', paddingRight: 16 }
});
