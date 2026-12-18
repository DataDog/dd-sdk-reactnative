/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

/** Determines when a precomputed client completes an evaluation context operation. */
export interface ConfigurationLoadingPolicy {
    readonly clientReadyOn: 'CONFIGURATION' | 'FETCH';
}

// eslint-disable-next-line @typescript-eslint/no-redeclare
export const ConfigurationLoadingPolicy = Object.freeze({
    /** The default waits for the existing fetch and recovery path. */
    DEFAULT: Object.freeze<ConfigurationLoadingPolicy>({
        clientReadyOn: 'FETCH'
    }),
    /** Creates a policy. Omitted fields retain the default fetch readiness. */
    create: (
        options: Partial<ConfigurationLoadingPolicy> = {}
    ): ConfigurationLoadingPolicy =>
        Object.freeze({ clientReadyOn: options.clientReadyOn ?? 'FETCH' })
});
