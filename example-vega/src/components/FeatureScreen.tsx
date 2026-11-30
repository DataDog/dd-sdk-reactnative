/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { TVFocusGuideView } from '@amazon-devices/react-native-kepler';
import { useFocusEffect } from '@amazon-devices/react-navigation__native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import React, { useCallback, useRef, useState } from 'react';

import { ActionRunner } from '../app/ActionRunner';
import type { Result } from '../app/ActionRunner';
import { viewName } from '../app/features';
import type { Feature } from '../app/features';
import type { Action } from '../app/types';
import { colors } from '../theme';

import { TVButton } from './TVButton';

type Props = { feature: Feature; viewKey: string; onBack: () => void };
type Entry = Result & { id: number; time: string };

export function FeatureScreen({ feature, viewKey, onBack }: Props) {
    const runner = useRef<ActionRunner>();
    const [actions, setActions] = useState<Action[]>([]);
    const [busy, setBusy] = useState(false);
    const [confirmation, setConfirmation] = useState<Action>();
    const [results, setResults] = useState<Entry[]>([]);
    const nextId = useRef(0);
    const append = useCallback((result: Result) => {
        const entry = {
            ...result,
            id: nextId.current++,
            time: new Date().toLocaleTimeString()
        };
        setResults(previous => [entry, ...previous].slice(0, 40));
    }, []);

    useFocusEffect(
        useCallback(() => {
            const session = new ActionRunner(feature.create, {
                viewKey,
                viewName: viewName(feature.title)
            });
            runner.current = session;
            setActions(session.set.actions);
            setBusy(false);
            setConfirmation(undefined);
            return () => {
                runner.current = undefined;
                // Old view keys may be stopped, but cleanup must not restart a view over the next screen.
                session
                    .close()
                    .catch(error =>
                        console.warn('Example cleanup failed', error)
                    );
            };
        }, [feature, viewKey])
    );

    const run = (item: Action) => {
        runner.current?.run(item, append, setBusy);
    };
    return (
        <View style={styles.container}>
            <ScrollView style={styles.controls}>
                <TVFocusGuideView autoFocus>
                    <Text style={styles.title}>{feature.title}</Text>
                    <Text style={styles.description}>
                        {feature.description}
                    </Text>
                    {confirmation ? (
                        <View>
                            <Text style={styles.warning}>
                                Confirm: {confirmation.label}. This may remove
                                pending data or terminate the app.
                            </Text>
                            <TVButton
                                label="Cancel"
                                testID="cancel-destructive"
                                preferredFocus
                                onPress={() => setConfirmation(undefined)}
                            />
                            <TVButton
                                label={`Confirm ${confirmation.label}`}
                                testID="confirm-destructive"
                                destructive
                                onPress={() => {
                                    setConfirmation(undefined);
                                    run(confirmation);
                                }}
                            />
                        </View>
                    ) : (
                        actions.map((item, index) => (
                            <TVButton
                                key={item.id}
                                label={item.label}
                                testID={item.id}
                                preferredFocus={index === 0}
                                disabled={busy}
                                destructive={item.destructive}
                                onPress={() =>
                                    item.destructive
                                        ? setConfirmation(item)
                                        : run(item)
                                }
                            />
                        ))
                    )}
                    <TVButton
                        label="Back to Home"
                        testID="back-home"
                        disabled={busy}
                        onPress={onBack}
                    />
                </TVFocusGuideView>
            </ScrollView>
            <View style={styles.results}>
                <Text style={styles.resultTitle}>
                    {busy ? 'Running…' : 'Results'}
                </Text>
                <Text style={styles.description}>
                    Completion means the call ran. Verify event delivery in
                    Datadog separately.
                </Text>
                <TVButton
                    label="Clear results"
                    testID="clear-results"
                    disabled={busy}
                    onPress={() => setResults([])}
                />
                <ScrollView>
                    {results.length === 0 ? (
                        <Text style={styles.description}>
                            Choose an action to begin.
                        </Text>
                    ) : (
                        results.map(entry => (
                            <View key={entry.id} style={styles.entry}>
                                <Text
                                    style={[
                                        styles.resultLabel,
                                        entry.failed && styles.error
                                    ]}
                                >
                                    {entry.time} · {entry.label}
                                </Text>
                                <Text style={styles.description}>
                                    {entry.failed ? 'Failed: ' : ''}
                                    {entry.message}
                                </Text>
                            </View>
                        ))
                    )}
                </ScrollView>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        flexDirection: 'row',
        padding: 44,
        paddingHorizontal: 64,
        backgroundColor: colors.background
    },
    controls: { flex: 1, paddingRight: 28 },
    title: {
        color: colors.text,
        fontSize: 36,
        fontWeight: 'bold',
        marginBottom: 16
    },
    description: {
        color: colors.textSecondary,
        fontSize: 19,
        lineHeight: 27,
        marginBottom: 16
    },
    results: {
        flex: 1,
        padding: 24,
        backgroundColor: colors.surfaceMuted,
        borderRadius: 8
    },
    resultTitle: { color: colors.text, fontSize: 30, marginBottom: 16 },
    entry: {
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        paddingVertical: 12
    },
    resultLabel: {
        color: colors.text,
        fontWeight: 'bold',
        fontSize: 21,
        marginBottom: 8
    },
    error: { color: colors.error },
    warning: { color: colors.warning, fontSize: 22, marginBottom: 16 }
});
