/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import WebKit
import DatadogWebViewTracking
import DatadogSDKReactNative
import DatadogCore
import DatadogInternal
#if SWIFT_PACKAGE
// Swift Package Manager builds RCTDatadogTrackableWebView as a separate module.
import DatadogSDKReactNativeWebViewView
#endif

@objc public class RCTDatadogWebViewTracking: NSObject {
    /**
     Enables tracking on the given WebView.
     
     - Parameter webView: The WebView to enable tracking on.
     - Parameter allowedHosts: The allowed hosts.
     - Note: If the SDK core is not available immediately, this method will register a listener and
     enable tracking only when the core will be initialized.
     */
    @objc public func enable(webView: RCTDatadogTrackableWebView, allowedHosts: Set<String>) {
        guard !webView.isTrackingEnabled else { return }

        if DatadogSDKWrapper.shared.isInitialized {
            enableWebViewTracking(webView: webView, allowedHosts: allowedHosts, core: DatadogSDKWrapper.shared.core)
        } else {
            // One listener per WebView: several WebViews can register before initialization.
            DatadogSDKWrapper.shared.addOnSdkInitializedListener { [weak self, weak webView] core in
                guard let self = self, let webView = webView else {
                    return
                }
                self.enableWebViewTracking(webView: webView, allowedHosts: allowedHosts, core: core)
            }
        }
    }

    private func enableWebViewTracking(
        webView: RCTDatadogTrackableWebView,
        allowedHosts: Set<String>,
        core: DatadogCoreProtocol
    ) {
        guard let wkWebView = webView.getWKWebView() else {
            return
        }
        DispatchQueue.main.async {
            // The same WebView can register several listeners (each `enable` call before initialization).
            guard !webView.isTrackingEnabled else { return }
            WebViewTracking.enable(webView: wkWebView, hosts: allowedHosts, in: core)
            webView.isTrackingEnabled = true
        }
    }
}
