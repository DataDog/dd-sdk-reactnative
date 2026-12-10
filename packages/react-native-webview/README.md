# React-Native Monitoring for react-native-webview

## Overview

Real User Monitoring (RUM) allows you to monitor web views and eliminate blind spots in your hybrid React Native applications.

You can perform the following:

-   Track user journeys across web and native components in mobile applications
-   Scope the root cause of latency to web pages or native components in mobile applications
-   Support users that have difficulty loading web pages on mobile devices

RUM supports web views created using [react-native-webview][3].

## Setup

### Prerequisites

Set up the RUM Browser SDK on the web page you want rendered on your mobile React Native application. For more information, see [RUM Browser Monitoring][1].

Add `react-native-webview` to your application following the [official installation documentation][4].

**Minimum React Native version**: React Native 0.75 or higher. The native iOS SDK is resolved through Swift Package Manager, which needs React Native 0.75 or higher.

**Maximum `react-native-webview` version on iOS**: 15.x. The iOS build fails with `react-native-webview` 16 or higher, because version 16 removed the iOS `RNCWebViewManager` class that this package extends.

### React Native Swift Package Manager integration (iOS)

Follow these steps if your app uses React Native's Swift Package Manager integration (`npx react-native spm`) instead of CocoaPods. This integration requires React Native 0.88 or higher. The React Native 0.87 preview is not supported.

`react-native-webview` does not ship a `Package.swift`, so you must generate and edit one:

1. Generate a `Package.swift` for `react-native-webview`:

   ```sh
   npx react-native spm scaffold
   ```

2. Edit `node_modules/react-native-webview/Package.swift`:

   - Add these defines to the target's `cxxSettings`. Without them, `react-native-webview` does not compile:

     ```swift
     .define("FOLLY_NO_CONFIG"),
     .define("FOLLY_MOBILE", to: "1"),
     .define("FOLLY_USE_LIBCPP", to: "1"),
     .define("FOLLY_CFG_NO_COROUTINES", to: "1"),
     ```

   - Set `platforms` to `[.iOS("15.1")]`. The scaffolder sets `platforms` to your app's deployment target. If that target is higher than iOS 15.1, `@datadog/mobile-react-native-webview` fails to resolve.

   - Delete the line `// AUTO-SCAFFOLDED by react-native spm scaffold — safe to edit & commit via patch-package.` at the top of the file. While that line is there, `npx react-native spm add` and `npx react-native spm update` reset `platforms` to your app's deployment target. Without it, React Native leaves the file as you edited it. To regenerate the file later, for example after upgrading React Native, delete it and run `npx react-native spm scaffold` again.

3. Save your changes as a patch, for example with `npx patch-package react-native-webview`. The generated file is in `node_modules`, so the next package install deletes it. `patch-package` only reapplies patches if your app runs it in a `postinstall` script: see the [patch-package setup instructions](https://github.com/ds300/patch-package#set-up).

This setup was tested with `react-native-webview` 14.0.1.

### Instrument your web views

Import `WebView` from `@datadog/mobile-react-native-webview` instead of `react-native-webview`:

```javascript
import { WebView } from '@datadog/mobile-react-native-webview';
// or
import WebView from '@datadog/mobile-react-native-webview';
```

You can use all existing functionalities from `react-native-webview` as the `WebView` component from `@datadog/mobile-react-native-webview` wraps the `react-native-webview` component.

Provide the list of hosts to be tracked by Datadog inside the web view by using the `allowedHosts` prop of your `WebView` component:

```javascript
<WebView
    source={{ uri: 'https://www.example.com' }}
    allowedHosts={['example.com']}
/>
```

## Access your web views

Your web views appear in the [RUM Explorer][2] with associated `service` and `source` attributes. The `service` attribute indicates the web component the web view is generated from, and the `source` attribute denotes the mobile application's platform, such as React Native.

Filter on your React Native applications, and click a session. A side panel with a list of events in the session appears.

{{< img src="real_user_monitoring/react_native/reactnative_webview_session.png" alt="webview session example" >}}

Click **Open View waterfall** to navigate from the session to a resource waterfall visualization in the view's **Performance** tab.

[1]: https://docs.datadoghq.com/real_user_monitoring/browser/#npm
[2]: https://app.datadoghq.com/rum/explorer
[3]: https://github.com/react-native-webview/react-native-webview
[4]: https://github.com/react-native-webview/react-native-webview/blob/master/docs/Getting-Started.md
