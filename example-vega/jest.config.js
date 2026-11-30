/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

module.exports = {
    preset: 'react-native',
    roots: ['<rootDir>/src', '<rootDir>/test'],
    testMatch: ['**/test/**/*.test.ts?(x)'],
    setupFiles: ['<rootDir>/test/setup.js'],
    transform: { '^.+\\.[jt]sx?$': 'babel-jest' },
    transformIgnorePatterns: [
        'node_modules/(?!((@)?react-native|@amazon-devices)/)'
    ]
};
