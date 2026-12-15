/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import type { CoreConfiguration } from '../features/CoreConfiguration';

import { getRemoteConfigurationSnapshot } from './RemoteConfigurationState';
import {
    applyRemoteConfiguration,
    matchesConfiguration
} from './applyRemoteConfiguration';
import { REMOTE_CONFIGURATION_ID_KEY } from './types';

/**
 * The RC ID set in `additionalConfiguration`, when it is a non-blank string.
 */
export const getRemoteConfigurationId = (configuration: {
    additionalConfiguration?: { [k: string]: any };
}): string | undefined => {
    const rcId =
        configuration.additionalConfiguration?.[REMOTE_CONFIGURATION_ID_KEY];
    return typeof rcId === 'string' && rcId.trim() !== '' ? rcId : undefined;
};

/**
 * Applies the stored Remote Configuration when it was fetched for this configuration.
 * Returns the same configuration object when nothing is applied.
 */
export const resolveRemoteConfiguration = <T extends CoreConfiguration>(
    configuration: T
): { configuration: T; applied: boolean } => {
    const snapshot = getRemoteConfigurationSnapshot();
    if (!snapshot) {
        return { configuration, applied: false };
    }

    const matches =
        snapshot.nativeApplied !== null
            ? snapshot.nativeApplied
            : matchesConfiguration(
                  snapshot,
                  getRemoteConfigurationId(configuration),
                  configuration.site
              );
    if (!matches) {
        return { configuration, applied: false };
    }

    const merged = applyRemoteConfiguration(configuration, snapshot);
    return { configuration: merged, applied: merged !== configuration };
};
