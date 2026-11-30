# Vega example app

A TV app for exploring `@datadog/mobile-react-native-vega`. It uses the SDK
workspaces in this repository. It targets React Native 0.72 with Metro 0.76.5.

## Set up

Install the Vega SDK and activate its build environment. The Vega 0.23 toolchain
was used for local validation; this example does not establish compatibility
with every Vega or React Native release.

From the repository root:

```sh
yarn install
yarn prepare
cp example-vega/src/ddCredentials.example.ts example-vega/src/ddCredentials.ts
```

Fill in your RUM application ID, client token and environment in
`src/ddCredentials.ts`. This file is ignored by Git. Never commit real credentials.
Configuration lives in `src/app/configuration.ts`. RUM and logs are enabled,
including automatic interactions, resources, JavaScript errors, native crashes
and log correlation. Tracing product APIs, WebView and session replay are not
part of this example.

Run all app commands from `example-vega`:

```sh
yarn start
yarn build:debug
# Or build an optimized application:
yarn build:release
```

The build scripts first build the workspace Vega bridge, then invoke `react-native build-vega`. Install the generated package on
your device with the Vega tooling. Native builds require an active Vega SDK;
JavaScript tests do not.

The example has its own React, React Native and Metro dependencies. Its Metro
configuration watches the workspace sources and directs React and React Native
imports to the app's copies. No `unstable_enablePackageExports` opt-in is needed.
Run `yarn prepare` again after SDK changes that affect built declarations or
Metro tooling. This workspace app is for development; testing published package
contents still requires a standalone app with packed SDK packages.

## Screens

| Screen | Features |
| --- | --- |
| Views & Sessions | Automatic navigation views, manual lifecycles, attributes, app display, session restart |
| Network & Resources | Real HTTP requests, status and duration, synthetic manual resources |
| Scenarios | Quick smoke, feature sequences and Run All |
| About & Setup | SDK/runtime versions, configuration and known limitations |

Use the TV remote to move between controls. Focused controls have a light
background and dark labels. The Back control and the remote's back action return
to Home.

Navigation tracking starts when the container is ready and stops on unmount.
Manual view tests restore the navigation view when stopped. Leaving a screen
closes its manually started view or resource after work in progress finishes,
without restarting that screen over the next view. Requests go to the public
`httpbin.org` endpoint without custom credentials.

The results panel records up to 40 entries. Completion means the SDK call ran;
verify event delivery in Datadog separately.

Scenarios reuse the individual network and view actions. Run a quick smoke,
a feature sequence or all available scenarios. Leaving the screen prevents later
scenario steps from starting. Results do not verify backend ingestion.

## Checks

From `example-vega`:

```sh
yarn test
yarn typecheck
yarn lint
```

The repository's `yarn test` continues to run SDK package tests. App tests run
separately and cover navigation choices, TV focus, action cleanup and scenarios.
Build outputs, tarballs, local credentials and native binaries are ignored.
