/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import React, { useState } from 'react';

import { colors } from '../theme';

type Props = {
    label: string;
    detail?: string;
    onPress: () => void;
    testID: string;
    disabled?: boolean;
    preferredFocus?: boolean;
    destructive?: boolean;
};

export function TVButton({
    label,
    detail,
    onPress,
    testID,
    disabled,
    preferredFocus,
    destructive
}: Props) {
    const [focused, setFocused] = useState(false);
    return (
        <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: Boolean(disabled) }}
            activeOpacity={1}
            disabled={disabled}
            hasTVPreferredFocus={preferredFocus}
            onPress={onPress}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            testID={testID}
            style={[
                styles.button,
                destructive && styles.destructive,
                focused && styles.focused,
                disabled && styles.disabled
            ]}
        >
            <Text style={[styles.label, focused && styles.focusText]}>
                {label}
            </Text>
            {detail ? (
                <Text style={[styles.detail, focused && styles.focusText]}>
                    {detail}
                </Text>
            ) : null}
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    button: {
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 3,
        borderRadius: 8,
        padding: 18,
        marginBottom: 12
    },
    focused: {
        backgroundColor: colors.focusSurface,
        borderColor: colors.focus
    },
    destructive: { borderColor: colors.error },
    disabled: { opacity: 0.55 },
    label: { color: colors.text, fontSize: 22, fontWeight: 'bold' },
    detail: { color: colors.textSecondary, fontSize: 18, marginTop: 6 },
    focusText: { color: colors.focusText }
});
