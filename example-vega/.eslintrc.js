/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

module.exports = {
    root: true,
    extends: ['../.eslintrc.js'],
    rules: {
        'import/no-extraneous-dependencies': [
            'error',
            { devDependencies: ['**/test/**'] }
        ],
        // Feature sequences intentionally await each SDK action in order.
        'no-await-in-loop': 'off',
        'react-hooks/exhaustive-deps': ['error', { additionalHooks: '' }]
    },
    overrides: [
        {
            files: ['src/assets.d.ts'],
            rules: { 'import/no-default-export': 'off' }
        }
    ]
};
