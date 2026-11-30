/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { createAboutActions, setupSummary } from '../features/about/actions';
import { createConsentActions } from '../features/consent/actions';
import { createContextActions } from '../features/context/actions';
import { createErrorActions } from '../features/errors/actions';
import { createInteractionActions } from '../features/interactions/actions';
import { createLogActions } from '../features/logs/actions';
import { createNetworkActions } from '../features/network/actions';
import { createScenarioActions } from '../features/scenarios/actions';
import { createViewActions } from '../features/views/actions';

import type { ActionSet, ScreenContext } from './types';

export type Feature = {
    name: string;
    title: string;
    description: string;
    create: (context: ScreenContext) => ActionSet;
};

export const features: Feature[] = [
    {
        name: 'Context',
        title: 'Attributes & Identity',
        description:
            'Global attributes, user and account details. Context changes also emit a RUM action and a correlated log.',
        create: createContextActions
    },
    {
        name: 'Consent',
        title: 'Consent & Data',
        description:
            'Choose tracking consent. clearAllData() currently removes pending-consent batches only; granted batches remain eligible for upload.',
        create: createConsentActions
    },
    {
        name: 'Views',
        title: 'Views & Sessions',
        description:
            'Navigation tracks each screen automatically. Try manual view lifecycles, attributes, app display and session changes here.',
        create: createViewActions
    },
    {
        name: 'Interactions',
        title: 'Interactions & Operations',
        description:
            'Automatic button tracking, custom and continuous actions, and feature operation success or failure.',
        create: createInteractionActions
    },
    {
        name: 'Network',
        title: 'Network & Resources',
        description:
            'Real requests use automatic resource tracking. Manual resources use synthetic response details without sending a request. SDK uploads are excluded from tracking.',
        create: createNetworkActions
    },
    {
        name: 'Logs',
        title: 'Logs',
        description:
            'Log levels, attributes and error details. Logs are configured to correlate with the current RUM view and context.',
        create: createLogActions
    },
    {
        name: 'Errors',
        title: 'Errors & Crashes',
        description:
            'Handled errors and automatic JavaScript errors. Deliberate crashes require confirmation. Reopen the app after a crash to allow the saved report to upload.',
        create: createErrorActions
    },
    {
        name: 'Scenarios',
        title: 'Scenarios',
        description:
            'Run feature sequences or a quick smoke test. Run All excludes deliberate crashes, data deletion and console errors. Completion does not verify backend ingestion.',
        create: createScenarioActions
    },
    {
        name: 'About',
        title: 'About & Setup',
        description: setupSummary,
        create: createAboutActions
    }
];

// A distinct prefix keeps navigation keys unchanged by the integration's name-based key formatting.
export const viewName = (title: string) => `Vega / ${title}`;
