/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { OpenFeature } from '@openfeature/web-sdk';

import { DatadogCoreProvider } from '../rules-based';

import {
    matchingContext,
    rulesConfiguration
} from './__utils__/coreConfiguration';

jest.mock('react-native', () => {
    throw new Error('Standalone evaluation loaded React Native');
});

it('evaluates a rules assignment in a JavaScript-only runtime', async () => {
    const provider = new DatadogCoreProvider();
    provider.setConfiguration(rulesConfiguration());
    try {
        await OpenFeature.setProviderAndWait(
            'portable',
            provider,
            matchingContext
        );
        expect(
            OpenFeature.getClient('portable').getBooleanValue(
                'test-flag',
                false
            )
        ).toBe(true);
    } finally {
        await OpenFeature.clearProviders();
        await OpenFeature.clearContext();
    }
});
