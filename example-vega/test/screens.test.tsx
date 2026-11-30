/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { DdRum } from '@datadog/mobile-react-native-vega';
import { VegaSampleCrash } from '@example-vega/native-crash-module';
import { StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';
import type { ReactTestRenderer } from 'react-test-renderer';
import React from 'react';

import { HomeScreen } from '../src/app/HomeScreen';
import { features } from '../src/app/features';
import { FeatureScreen } from '../src/components/FeatureScreen';
import { TVButton } from '../src/components/TVButton';
import { colors } from '../src/theme';

let rendered: ReactTestRenderer;
afterEach(() => {
    act(() => rendered?.unmount());
    jest.clearAllMocks();
});

test('Home links to all nine feature screens', () => {
    const navigate = jest.fn();
    act(() => {
        rendered = create(<HomeScreen onNavigate={navigate} />);
    });
    const buttons = rendered.root.findAllByType(TVButton);
    expect(buttons).toHaveLength(9);
    for (const [index, feature] of features.entries()) {
        act(() => buttons[index].props.onPress());
        expect(navigate).toHaveBeenLastCalledWith(feature.name);
    }
});

test('focused TV controls keep their labels readable', () => {
    act(() => {
        rendered = create(
            <TVButton label="Test" testID="button" onPress={() => undefined} />
        );
    });
    act(() =>
        rendered.root
            .findByProps({ testID: 'button', accessibilityRole: 'button' })
            .props.onFocus()
    );
    const text = rendered.root.find(
        node => node.props.children === 'Test' && node.props.style
    );
    expect(StyleSheet.flatten(text.props.style).color).toBe(colors.focusText);
});

test('crash actions require confirmation and can be cancelled', async () => {
    act(() => {
        rendered = create(
            <FeatureScreen
                feature={features[6]}
                viewKey="test"
                onBack={() => undefined}
            />
        );
    });
    const button = (id: string) => {
        const match = rendered.root
            .findAllByType(TVButton)
            .find(item => item.props.testID === id);
        if (!match) {
            throw new Error(`Missing button: ${id}`);
        }
        return match;
    };
    act(() => button('crash-native').props.onPress());
    expect(VegaSampleCrash.crashForTesting).not.toHaveBeenCalled();
    act(() => button('cancel-destructive').props.onPress());
    expect(VegaSampleCrash.crashForTesting).not.toHaveBeenCalled();
    act(() => button('crash-native').props.onPress());
    await act(async () => button('confirm-destructive').props.onPress());
    expect(VegaSampleCrash.crashForTesting).toHaveBeenCalledTimes(1);
    expect(DdRum.addError).not.toHaveBeenCalled();
});
