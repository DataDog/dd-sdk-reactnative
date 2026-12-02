# Swift Package Manager example app

This app checks that the SDK works in an app that uses React Native's Swift Package Manager
integration (`npx react-native spm`) instead of CocoaPods. It is iOS only.

The SDK supports this integration on React Native 0.88 and later. React Native 0.87 has a preview
of it, which names packages differently, and the SDK does not support it.

It links three packages from this repository:

- `@datadog/mobile-react-native` (`packages/core`)
- `@datadog/mobile-react-native-session-replay`
- `@datadog/react-native-internal-testing-tools`

It does not use `@datadog/mobile-react-native-webview`: see
[WebView tracking](#webview-tracking).

At launch, the app does these steps:

1. It initializes the SDK and Session Replay.
2. It sends a RUM view, an action, a log and a span.
3. It reads back the events that the native SDK recorded, through the internal testing tools.

The results are shown on screen and logged with the `DD_SPM_TEST` prefix.

## Run the app

1. Install the dependencies from the repository root, and generate the Session Replay assets:

   ```sh
   yarn install
   yarn workspace @datadog/mobile-react-native-session-replay build:assets
   ```

   The Session Replay package declares `assets/assets.json` and `assets/assets.bin` as Swift
   package resources. They are not committed, and SwiftPM fails the build when a declared resource
   is missing. `yarn prepare` also creates them. The published npm package contains them.

2. Create `example-spm/ddCredentials.js`. This file is ignored by git.

   ```js
   export const CLIENT_TOKEN = '<client token>';
   export const ENVIRONMENT = '<environment>';
   export const APPLICATION_ID = '<RUM application ID>';
   ```

3. Start Metro:

   ```sh
   cd example-spm
   yarn start
   ```

4. Open `ios/DdSdkReactNativeSpmExample.xcodeproj` in Xcode and run the
   `DdSdkReactNativeSpmExample` scheme. You can also run `yarn ios`.

There is no `pod install` step. Xcode resolves the packages when it opens the project, and the
`Sync SPM Autolinking` build phase regenerates the autolinking package on each build.

## How the app was set up

This is what a customer does to move a React Native app from CocoaPods to Swift Package Manager:

1. Create the app with the React Native 0.88 template.
2. Convert the Xcode project:

   ```sh
   npx react-native spm add --deintegrate
   ```

   This command runs `pod deintegrate`, removes React Native from the Podfile, and adds the
   Swift packages and build phases to the Xcode project. The files that it adds to the project
   are recorded in `ios/DdSdkReactNativeSpmExample.xcodeproj/.spm-injected.json`. To undo it, run
   `npx react-native spm deinit`.

The Datadog packages need no scaffolding, because each one ships its own `Package.swift`. Apps
with native dependencies that do not ship one generate it with `npx react-native spm scaffold`.

### Files to keep

- `ios/Podfile` is a stripped Podfile that `spm add --deintegrate` leaves behind. Do not run
  `pod install` with it. Do not delete it: the React Native CLI finds the iOS project through it,
  and autolinking fails without it.
- `ios/ReactNativeSPM/` holds the build settings and the build phase scripts that `spm add`
  generates.

## Initialize the SDK from native code

To initialize the SDK before React Native starts, call it from the app delegate. In a Swift app
delegate, use the Swift API of the `DatadogSDKReactNative` module:

```swift
import DatadogSDKReactNative

// In application(_:didFinishLaunchingWithOptions:)
DdSdkNativeInitialization().initializeFromNative()
```

When the SDK is installed with CocoaPods, `DdSdkNativeInitialization` is in the same module.
`DdSdk.initFromNative()`, which the Objective-C setup uses, is in the `DatadogSDKReactNativeBridge`
module when the SDK is installed with Swift Package Manager.

## WebView tracking

`@datadog/mobile-react-native-webview` ships a `Package.swift`, but it depends on
`react-native-webview`, which does not ship one yet. Apps have to generate and patch that manifest
themselves (see the
[package README](../packages/react-native-webview/README.md#swift-package-manager-ios)). This app
leaves WebView out until `react-native-webview` supports Swift Package Manager.
