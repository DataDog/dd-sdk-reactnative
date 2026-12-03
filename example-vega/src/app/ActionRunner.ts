/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { errorMessage } from './types';
import type { Action, ActionSet, ScreenContext } from './types';

export type Result = { label: string; message: string; failed: boolean };

// Serialize screen actions and finish their cleanup after work already in flight.
export class ActionRunner {
    private closed = false;
    private busy = false;
    private pending: Promise<void> = Promise.resolve();
    readonly set: ActionSet;

    constructor(
        create: (context: ScreenContext) => ActionSet,
        context: Omit<ScreenContext, 'isActive'>
    ) {
        this.set = create({ ...context, isActive: () => !this.closed });
    }

    run(
        action: Action,
        report: (result: Result) => void,
        setBusy: (busy: boolean) => void
    ): Promise<void> {
        if (this.closed || this.busy) {
            return this.pending;
        }
        this.busy = true;
        setBusy(true);
        this.pending = (async () => {
            try {
                const message = await action.run();
                if (!this.closed) {
                    report({ label: action.label, message, failed: false });
                }
            } catch (error) {
                if (!this.closed) {
                    report({
                        label: action.label,
                        message: errorMessage(error),
                        failed: true
                    });
                }
            } finally {
                this.busy = false;
                if (!this.closed) {
                    setBusy(false);
                }
            }
        })();
        return this.pending;
    }

    async close(): Promise<void> {
        if (this.closed) {
            return;
        }
        this.closed = true;
        await this.pending;
        await this.set.cleanup?.();
    }
}
