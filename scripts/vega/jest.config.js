/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

module.exports = {
    rootDir: '../..',
    roots: ['<rootDir>/scripts/vega'],
    testMatch: ['**/__tests__/**/*.test.js'],
    testEnvironment: 'node',
    watchman: false,
    transform: {}
};
