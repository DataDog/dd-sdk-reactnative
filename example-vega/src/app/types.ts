/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

export type Action = {
    id: string;
    label: string;
    run: () => Promise<string>;
    destructive?: boolean;
};

export type ActionSet = {
    actions: Action[];
    cleanup?: () => Promise<void>;
};

export type ScreenContext = {
    viewKey: string;
    viewName: string;
    isActive: () => boolean;
};

let sequence = 0;
export const makeKey = (prefix: string) =>
    `${prefix}-${Date.now()}-${sequence++}`;
export const wait = (ms: number) =>
    new Promise<void>(resolve => setTimeout(resolve, ms));
export const errorMessage = (error: unknown) =>
    error instanceof Error ? error.message : String(error);

export function action(
    id: string,
    label: string,
    run: () => Promise<unknown>,
    message = 'SDK call completed'
): Action {
    return {
        id,
        label,
        run: async () => {
            await run();
            return message;
        }
    };
}
