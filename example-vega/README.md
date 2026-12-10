# Vega example app

A TV app for exploring `@datadog/mobile-react-native-vega`. It uses the SDK
workspaces in this repository and includes an app-owned module for native crash
testing. It targets React Native 0.72 with Metro 0.76.5.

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

The build scripts first build the workspace Vega bridge and the app-owned crash
module, then invoke `react-native build-vega`. Install the generated package on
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
| Attributes & Identity | Global attributes, user and account details, context events |
| Consent & Data | Pending, granted and denied consent; pending-data clearing |
| Views & Sessions | Automatic navigation views, manual lifecycles, attributes, app display, session restart |
| Interactions & Operations | Automatic press tracking, custom and continuous actions, feature operations |
| Network & Resources | Real HTTP requests, status and duration, synthetic manual resources |
| Logs | Levels, attributes, error details and RUM correlation |
| Errors & Crashes | Handled and automatic JS errors, deliberate JS and native crashes |
| Scenarios | Quick smoke, feature sequences and Run All |
| About & Setup | SDK/runtime versions, configuration and known limitations |

Use the TV remote to move between controls. Focused controls have a light
background and dark labels. The Back control and the remote's back action return
to Home. The results panel records completed calls and errors, with a maximum of
40 entries. Completion does not prove that an event reached Datadog; check the
backend separately. Changing consent affects later actions across all screens.
Network requests send no custom credentials to the public `httpbin.org` endpoint.

Scenarios reuse the same actions as the individual screens. Run All excludes
crashes, data deletion and automatic console errors. A consent scenario restores
the consent previously selected in this app. Manually started views, resources,
actions and operations are closed when leaving their screen, after any action
already in progress finishes.

Destructive controls require confirmation. With C++ SDK 0.10.0,
`clearAllData()` removes pending-consent batches only; granted-consent batches
remain eligible for upload.

A deliberate crash terminates the app (or raises an uncaught JS error). Reopen
the app afterward to allow the saved report to upload. The native crash belongs
to `native-modules/vega-sample-crash`, not the SDK. See that module's README for
symbol upload instructions. Verify symbolication and event delivery on a device.

## Checks

From `example-vega`:

```sh
yarn test
yarn typecheck
yarn lint
```

The repository's `yarn test` continues to run SDK package tests. App tests run
separately and cover navigation choices, TV focus, confirmation, action cleanup,
scenario safety and consent restoration. Native crashes are mocked in tests.
Build outputs, tarballs, local credentials and native binaries are ignored.
