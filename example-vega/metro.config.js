/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const {
    withDatadogMetroConfig
} = require('@datadog/mobile-react-native/metro');

const root = path.resolve(__dirname, '..');
const appModules = path.join(__dirname, 'node_modules');
const blocked = [
    path.join(root, 'node_modules/react'),
    path.join(root, 'node_modules/react-native'),
    path.join(root, 'packages/react-native-vega/build'),
    path.join(__dirname, '.local-artifacts'),
    path.join(__dirname, 'build'),
    path.join(__dirname, 'native-modules/vega-sample-crash/build')
];

module.exports = withDatadogMetroConfig(
    mergeConfig(getDefaultConfig(__dirname), {
        projectRoot: __dirname,
        watchFolders: [root],
        resolver: {
            unstable_enableSymlinks: true,
            nodeModulesPaths: [appModules, path.join(root, 'node_modules')],
            blockList: blocked.map(
                directory =>
                    new RegExp(
                        `^${directory.replace(
                            /[.*+?^${}()|[\]\\]/g,
                            '\\$&'
                        )}/.*$`
                    )
            ),
            extraNodeModules: {
                react: path.join(appModules, 'react'),
                'react-native': path.join(appModules, 'react-native')
            },
            // Workspace SDK sources must use this app's React and RN versions.
            resolveRequest(context, name, platform) {
                if (/^(react|react-native)(\/|$)/.test(name)) {
                    return context.resolveRequest(
                        context,
                        path.join(appModules, name),
                        platform
                    );
                }
                return context.resolveRequest(context, name, platform);
            }
        }
    })
);
