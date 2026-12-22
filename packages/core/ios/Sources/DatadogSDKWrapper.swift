/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import DatadogCore
import DatadogLogs
import DatadogRUM
import DatadogTrace
import DatadogCrashReporting
import DatadogInternal
import Foundation


#if os(iOS)
import DatadogWebViewTracking
#endif

public typealias OnSdkInitializedListener = (DatadogCoreProtocol) -> Void

/// Wrapper around the Datadog SDK. Use DatadogSDKWrapper.shared to access the instance.
public class DatadogSDKWrapper {
    // Singleton
    public static var shared = DatadogSDKWrapper()

    // Initialization callbacks, registered and notified from several queues.
    internal var onSdkInitializedListeners: [OnSdkInitializedListener] {
        get { locked { _onSdkInitializedListeners } }
        set { locked { _onSdkInitializedListeners = newValue } }
    }

    internal private(set) var loggerConfiguration = DatadogLogs.Logger.Configuration()

    // `instanceName`, `isInstanceResolved` and `hasInitializedCore` are written during initialization
    // and read from several queues.
    private let lock = NSLock()
    private var _instanceName: String = CoreRegistry.defaultInstanceName
    private var _isInstanceResolved = false
    private var _hasInitializedCore = false
    private var _onSdkInitializedListeners: [OnSdkInitializedListener] = []

    private func locked<T>(_ block: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return block()
    }

    /// Name of the Datadog core instance used by the React Native SDK.
    public internal(set) var instanceName: String {
        get { locked { _instanceName } }
        set { locked { _instanceName = newValue } }
    }

    /// True once initialization chose the core instance (`instanceName`).
    /// Before that, the React Native SDK does not know which instance it uses, so it must not use any:
    /// the default instance can belong to the host app in a brownfield app.
    internal var isInstanceResolved: Bool {
        get { locked { _isInstanceResolved } }
        set { locked { _isInstanceResolved = newValue } }
    }

    /// The Datadog core instance used by the React Native SDK, or a no-op core until initialization
    /// chose the instance.
    /// Use it instead of `CoreRegistry.default`, so that the SDK never reads from or writes to
    /// another instance (for example the host app's default instance in a brownfield app).
    public var core: DatadogCoreProtocol {
        let (resolved, name) = locked { (_isInstanceResolved, _instanceName) }
        return resolved ? CoreRegistry.instance(named: name) : NOPDatadogCore()
    }

    /// Returns true if the core instance used by the React Native SDK is chosen and initialized.
    public var isInitialized: Bool {
        let (resolved, name) = locked { (_isInstanceResolved, _instanceName) }
        return resolved && Datadog.isInitialized(instanceName: name)
    }

    /// True once the React Native SDK initialized its own core instance.
    internal var hasInitializedCore: Bool {
        get { locked { _hasInitializedCore } }
        set { locked { _hasInitializedCore = newValue } }
    }

    /// True while the core instance initialized by the React Native SDK is running.
    /// A later initialization (for example from JS after `initializeFromNative`) keeps this instance.
    internal var isCoreBound: Bool {
        hasInitializedCore && isInitialized
    }

    /// Chooses the core instance used by the React Native SDK.
    internal func resolveInstance(named name: String) {
        locked {
            _instanceName = name
            _isInstanceResolved = true
        }
    }

    private init() { }

    public func addOnSdkInitializedListener(listener: @escaping OnSdkInitializedListener) {
        locked { _onSdkInitializedListeners.append(listener) }
    }

    // SDK Wrapper
    internal func initialize(
        coreConfiguration: Datadog.Configuration,
        loggerConfiguration: DatadogLogs.Logger.Configuration,
        trackingConsent: TrackingConsent
    ) -> Void {
        let core = Datadog.initialize(
            with: coreConfiguration,
            trackingConsent: trackingConsent,
            instanceName: instanceName
        )
        locked {
            _isInstanceResolved = true
            _hasInitializedCore = true
        }
        notifyOnSdkInitializedListeners(core: core)
        self.loggerConfiguration = loggerConfiguration
    }

    internal func notifyOnSdkInitializedListeners(core: DatadogCoreProtocol) {
        // Listeners run outside the lock: they can read the wrapper state.
        for listener in onSdkInitializedListeners {
            listener(core)
        }
    }

#if os(iOS)
    // Webview
    private var webviewMessageEmitter: InternalExtension<WebViewTracking>.AbstractMessageEmitter?

    internal func enableWebviewTracking() {
        webviewMessageEmitter = WebViewTracking._internal.messageEmitter(in: core)
    }

    internal func sendWebviewMessage(body: NSString) throws {
        try self.webviewMessageEmitter?.send(body: body)
    }
#endif
}
