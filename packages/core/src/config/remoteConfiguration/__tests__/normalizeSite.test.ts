/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import schema from '../../../../datadog-configuration.schema.json';
import { isNormalizedSite, normalizeSite } from '../normalizeSite';

describe('normalizeSite', () => {
    it.each([
        ['US1', 'us1'],
        ['us1', 'us1'],
        ['US', 'us1'],
        ['us', 'us1'],
        ['EU1', 'eu1'],
        ['EU', 'eu1'],
        ['eu', 'eu1'],
        ['GOV', 'us1_fed'],
        ['gov', 'us1_fed'],
        ['US1_FED', 'us1_fed'],
        ['US3', 'us3'],
        ['us3', 'us3'],
        ['US5', 'us5'],
        ['US2_FED', 'us2_fed'],
        ['AP1', 'ap1'],
        ['AP2', 'ap2'],
        ['ap2', 'ap2'],
        ['UK1', 'uk1'],
        ['uk1', 'uk1']
    ])('maps %s to %s', (site, expected) => {
        expect(normalizeSite(site)).toBe(expected);
    });

    it.each([undefined, null, '', 42, {}])(
        'maps a missing or non-string site (%p) to us1',
        site => {
            expect(normalizeSite(site)).toBe('us1');
        }
    );

    it.each([
        'staging',
        'us4',
        ' us1',
        'datadoghq.com',
        'constructor',
        '__proto__'
    ])('maps the unknown site "%s" to us1, like the native bridges', site => {
        expect(normalizeSite(site)).toBe('us1');
    });

    it('supports every site of the configuration file schema', () => {
        const findSiteEnum = (node: any): string[] | undefined => {
            if (node === null || typeof node !== 'object') {
                return undefined;
            }
            if (node.site && Array.isArray(node.site.enum)) {
                return node.site.enum;
            }
            for (const value of Object.values(node)) {
                const found = findSiteEnum(value);
                if (found) {
                    return found;
                }
            }
            return undefined;
        };
        const schemaSites = findSiteEnum(schema);

        expect(schemaSites).toBeDefined();
        for (const site of schemaSites as string[]) {
            const lowercased = site.toLowerCase();
            expect(normalizeSite(site)).toBe(lowercased);
            expect(isNormalizedSite(lowercased)).toBe(true);
        }
        expect(
            [
                'us1',
                'us3',
                'us5',
                'eu1',
                'ap1',
                'ap2',
                'uk1',
                'us1_fed',
                'us2_fed'
            ]
                .map(site => site.toUpperCase())
                .sort()
        ).toEqual([...(schemaSites as string[])].sort());
    });
});

describe('isNormalizedSite', () => {
    it.each(['US1', 'us', 'us6', 'staging', 'constructor', '', undefined, 1])(
        'rejects %p',
        site => {
            expect(isNormalizedSite(site)).toBe(false);
        }
    );
});
