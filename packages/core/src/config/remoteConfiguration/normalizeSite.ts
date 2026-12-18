/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import type { NormalizedSite } from './types';

// Mirrors the site parsing of the native bridges (Android `buildSite`, iOS `asSite`).
const SITES_BY_NAME: { [name: string]: NormalizedSite } = {
    us1: 'us1',
    us: 'us1',
    eu1: 'eu1',
    eu: 'eu1',
    us3: 'us3',
    us5: 'us5',
    us1_fed: 'us1_fed',
    gov: 'us1_fed',
    us2_fed: 'us2_fed',
    ap1: 'ap1',
    ap2: 'ap2',
    uk1: 'uk1'
};

const DEFAULT_SITE: NormalizedSite = 'us1';

const hasOwn = (object: object, key: string): boolean =>
    Object.prototype.hasOwnProperty.call(object, key);

export const normalizeSite = (site?: unknown): NormalizedSite => {
    if (typeof site !== 'string') {
        return DEFAULT_SITE;
    }
    const lowercased = site.toLowerCase();
    return hasOwn(SITES_BY_NAME, lowercased)
        ? SITES_BY_NAME[lowercased]
        : DEFAULT_SITE;
};

export const isNormalizedSite = (site: unknown): site is NormalizedSite =>
    typeof site === 'string' &&
    hasOwn(SITES_BY_NAME, site) &&
    SITES_BY_NAME[site] === site;
