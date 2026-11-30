/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import type { KeplerTurboModule } from '@amazon-devices/keplerscript-turbomodule-api';
import { TurboModuleRegistry } from '@amazon-devices/keplerscript-turbomodule-api';

export interface NativeVegaSampleCrash extends KeplerTurboModule {
    crashForTesting(): Promise<void>;
}

export const VegaSampleCrash = {
    async crashForTesting(): Promise<void> {
        const native = TurboModuleRegistry.get<NativeVegaSampleCrash>(
            'VegaSampleCrash'
        );
        if (!native) {
            throw new Error(
                'Build and install the app-owned crash module first'
            );
        }
        await native.crashForTesting();
    }
};
