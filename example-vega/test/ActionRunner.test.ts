/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { ActionRunner } from '../src/app/ActionRunner';
import { action } from '../src/app/types';

const context = { viewKey: 'test-key', viewName: 'Test' };

test('serializes actions, cleans up after an in-flight call, and suppresses updates after leaving', async () => {
    let complete!: () => void;
    const work = jest.fn(
        () =>
            new Promise<void>(resolve => {
                complete = resolve;
            })
    );
    const cleanup = jest.fn(async () => undefined);
    const report = jest.fn();
    const busy = jest.fn();
    let active!: () => boolean;
    const runner = new ActionRunner(scope => {
        active = scope.isActive;
        return { actions: [], cleanup };
    }, context);
    const pending = runner.run(action('work', 'Work', work), report, busy);
    runner.run(action('work', 'Work', work), report, busy);
    expect(work).toHaveBeenCalledTimes(1);
    const closed = runner.close();
    expect(active()).toBe(false);
    expect(cleanup).not.toHaveBeenCalled();
    complete();
    await pending;
    await closed;
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
    expect(busy.mock.calls).toEqual([[true]]);
    await runner.run(action('work', 'Work', work), report, busy);
    expect(work).toHaveBeenCalledTimes(1);
});

test('shows errors and allows another action afterward', async () => {
    const runner = new ActionRunner(() => ({ actions: [] }), context);
    const report = jest.fn();
    const busy = jest.fn();
    await runner.run(
        action('fail', 'Fail', async () => {
            throw new Error('Example failure');
        }),
        report,
        busy
    );
    expect(report).toHaveBeenLastCalledWith({
        label: 'Fail',
        message: 'Example failure',
        failed: true
    });
    await runner.run(
        action('ok', 'OK', async () => undefined),
        report,
        busy
    );
    expect(report).toHaveBeenLastCalledWith({
        label: 'OK',
        message: 'SDK call completed',
        failed: false
    });
    expect(busy.mock.calls).toEqual([[true], [false], [true], [false]]);
});
