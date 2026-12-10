# Swift Package Manager example app

This app checks that the SDK works in an app that uses React Native's Swift Package Manager
integration (`npx react-native spm`) instead of CocoaPods. It is iOS only.

The SDK supports this integration on React Native 0.88 and later. The SDK does not support the
React Native 0.87 preview of this integration, which names packages differently.

It links three packages from this repository:

- `@datadog/mobile-react-native` (`packages/core`)
- `@datadog/mobile-react-native-session-replay`
- `@datadog/react-native-internal-testing-tools`

The app does not use `@datadog/mobile-react-native-webview`. For details, see the
[WebView tracking](#webview-tracking) section.

At launch, the app does these steps:

1. It initializes the SDK and Session Replay.
2. It sends a RUM view, an action, a log, and a span.
3. It reads back the events that the native SDK recorded, through the internal testing tools.

The results are shown on screen and logged with the `DD_SPM_TEST` prefix.

## Run the app

1. Install the dependencies from the repository root, generate the Session Replay assets, and
   generate the Swift packages that the Xcode project references:

   ```sh
   yarn install
   yarn workspace @datadog/mobile-react-native-session-replay build:assets
   (cd example-spm && yarn spm update --yes)
   ```

   The Session Replay package declares `assets/assets.json` and `assets/assets.bin` as Swift
   package resources. They are not committed, and Swift Package Manager fails the build when a
   declared resource is missing. `yarn prepare` also creates them. The published npm package
   contains them.

   `yarn spm update` generates `ios/build/`: the React Native xcframeworks, the codegen package, and
   the autolinking package. They are not committed, so run it before you open the project in Xcode
   on a fresh checkout.

2. Create `example-spm/ddCredentials.js` with your credentials. Git ignores this file:

   ```js
   export const CLIENT_TOKEN = '<CLIENT_TOKEN>';
   export const ENVIRONMENT = '<ENV_NAME>';
   export const APPLICATION_ID = '<APPLICATION_ID>';
   ```

3. Start Metro:

   ```sh
   cd example-spm
   yarn start
   ```

4. Open `ios/DdSdkReactNativeSpmExample.xcodeproj` in Xcode and run the
   `DdSdkReactNativeSpmExample` scheme. You can also run `yarn ios`.

There is no `pod install` step. After `yarn spm update` has generated the packages, the
`Sync SPM Autolinking` build phase regenerates the autolinking package on each build.

## How the app was set up

The app was set up with the same steps you use to move a React Native app from CocoaPods to Swift
Package Manager:

1. Create the app with the React Native 0.88 template.
2. Convert the Xcode project:

   ```sh
   npx react-native spm add --deintegrate
   ```

   This command runs `pod deintegrate`, removes React Native from the Podfile, and adds the
   Swift packages and build phases to the Xcode project. The files that it adds to the project
   are recorded in `ios/DdSdkReactNativeSpmExample.xcodeproj/.spm-injected.json`. To undo it, run
   `npx react-native spm deinit`.

The Datadog packages need no scaffolding because each one ships its own `Package.swift`. If your app
has native dependencies that do not ship a `Package.swift`, generate one with
`npx react-native spm scaffold`.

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

`DdSdkNativeInitialization` is in the `DatadogSDKReactNative` module with both CocoaPods and Swift
Package Manager. You can also call `DdSdk.initFromNative()` from Swift, the call that the
Objective-C setup uses. With Swift Package Manager, `DdSdk` is in the `DatadogSDKReactNativeBridge`
module, so import that module to use it.

Native initialization reads its configuration from a `datadog-configuration.json` file. Add the
file to the app target's **Copy Bundle Resources** build phase; without it,
`initializeFromNative()` skips initialization. For the file format, see
[Initialize your native SDK before React Native starts](https://docs.datadoghq.com/real_user_monitoring/guide/initialize-your-native-sdk-before-react-native-starts).

## WebView tracking

`@datadog/mobile-react-native-webview` ships a `Package.swift`, but it depends on
`react-native-webview`, which does not ship one. Apps must generate and patch that manifest. For
instructions, see
[React Native Swift Package Manager integration (iOS)](../packages/react-native-webview/README.md#react-native-swift-package-manager-integration-ios)
in the WebView package README. This app leaves WebView out until `react-native-webview` supports
Swift Package Manager.
