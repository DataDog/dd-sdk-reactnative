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
    /// Latest allowed hosts of each WebView waiting for initialization. Used on the main queue only.
    private let pendingHosts = NSMapTable<AnyObject, NSSet>.weakToStrongObjects()

    /**
     Enables tracking on the given WebView.
     
     - Parameter webView: The WebView to enable tracking on.
     - Parameter allowedHosts: The allowed hosts.
     - Note: If the SDK core is not available immediately, this method will register a listener and
     enable tracking only when the core will be initialized, with the latest allowed hosts.
     */
    @objc public func enable(webView: RCTDatadogTrackableWebView, allowedHosts: Set<String>) {
        guard !webView.isTrackingEnabled else { return }

        if DatadogSDKWrapper.shared.isInitialized {
            enableAfterPropUpdates(webView: webView) { webView in
                self.enableWebViewTracking(webView: webView, allowedHosts: allowedHosts, core: DatadogSDKWrapper.shared.core)
            }
            return
        }

        // Several WebViews can wait for initialization, and their hosts can change meanwhile:
        // keep the latest hosts of each WebView and register one listener per WebView.
        let isWaiting = pendingHosts.object(forKey: webView) != nil
        pendingHosts.setObject(allowedHosts as NSSet, forKey: webView)
        guard !isWaiting else { return }

        DatadogSDKWrapper.shared.addOnSdkInitializedListener { [weak self, weak webView] core in
            DispatchQueue.main.async {
                self?.enablePendingWebViewTracking(webView: webView, core: core)
            }
        }
        // Initialization can complete between the check above and the listener registration.
        if DatadogSDKWrapper.shared.isInitialized {
            enableAfterPropUpdates(webView: webView) { webView in
                self.enablePendingWebViewTracking(webView: webView, core: DatadogSDKWrapper.shared.core)
            }
        }
    }

    /// `enable` runs from a prop setter: a later setter of the same update (for example
    /// `injectedJavaScriptBeforeContentLoaded`) can reset the user scripts, so install tracking after it.
    private func enableAfterPropUpdates(
        webView: RCTDatadogTrackableWebView,
        _ block: @escaping (RCTDatadogTrackableWebView) -> Void
    ) {
        DispatchQueue.main.async { [weak webView] in
            guard let webView = webView else { return }
            block(webView)
        }
    }

    private func enablePendingWebViewTracking(webView: RCTDatadogTrackableWebView?, core: DatadogCoreProtocol) {
        guard let webView = webView, let allowedHosts = pendingHosts.object(forKey: webView) as? Set<String> else {
            return
        }
        pendingHosts.removeObject(forKey: webView)
        enableWebViewTracking(webView: webView, allowedHosts: allowedHosts, core: core)
    }

    private func enableWebViewTracking(
        webView: RCTDatadogTrackableWebView,
        allowedHosts: Set<String>,
        core: DatadogCoreProtocol
    ) {
        guard let wkWebView = webView.getWKWebView() else {
            return
        }
        // Runs on the main queue, after the prop updates: install the script now, so that no navigation
        // starts before it.
        guard !webView.isTrackingEnabled else { return }
        WebViewTracking.enable(webView: wkWebView, hosts: allowedHosts, in: core)
        webView.isTrackingEnabled = true
    }
}
