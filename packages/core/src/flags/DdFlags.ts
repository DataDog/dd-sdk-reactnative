/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { InternalLog } from '../InternalLog';
import { SdkVerbosity } from '../config/types/SdkVerbosity';
import type { DdNativeFlagsType } from '../nativeModulesTypes';
import { getNativeDdFlags } from '../specs/NativeDdFlags';
import { getGlobalInstance } from '../utils/singletonUtils';

import { ConfigurationLoadingPolicy } from './ConfigurationLoadingPolicy';
import { FlagsClient } from './FlagsClient';
import type { DdFlagsType, FlagsConfiguration } from './types';

const FLAGS_MODULE = 'com.datadog.reactnative.flags';

/**
 * Implementation class for {@link DdFlagsType}. Please see the interface for documentation.
 */
class DdFlagsWrapper implements DdFlagsType {
    private get nativeFlags(): DdNativeFlagsType {
        return getNativeDdFlags() as DdNativeFlagsType;
    }

    private isFeatureEnabled = false;
    private loadingPolicy = ConfigurationLoadingPolicy.DEFAULT;

    /**
     * A map of client names to their corresponding {@link FlagsClient} instances.
     *
     * Each of these clients hold their own context and flags state.
     */
    private clients: Record<string, FlagsClient> = {};

    enable = async (configuration: FlagsConfiguration = {}): Promise<void> => {
        const loadingPolicy = ConfigurationLoadingPolicy.create(
            configuration.configurationLoadingPolicy
        );
        await this.nativeFlags.enable({
            enabled: true,
            ...configuration,
            ...(configuration.configurationLoadingPolicy
                ? { configurationLoadingPolicy: loadingPolicy }
                : {})
        });

        this.loadingPolicy = loadingPolicy;
        this.isFeatureEnabled = true;
    };

    getClient = (clientName: string = 'default'): FlagsClient => {
        if (!this.isFeatureEnabled) {
            InternalLog.log(
                '`DdFlags.getClient()` called before Datadog Flags feature have been enabled. Client will fall back to serving default flag values.',
                SdkVerbosity.ERROR
            );
        }

        if (!this.clients[clientName]) {
            this.clients[clientName] = new FlagsClient(
                clientName,
                this.loadingPolicy
            );
        }

        return this.clients[clientName];
    };
}

export const DdFlags: DdFlagsType = getGlobalInstance(
    FLAGS_MODULE,
    () => new DdFlagsWrapper()
);
