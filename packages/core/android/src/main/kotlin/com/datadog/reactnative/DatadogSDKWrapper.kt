/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */
@file:Suppress("TooManyFunctions")

package com.datadog.reactnative

import android.content.Context
import com.datadog.android.Datadog
import com.datadog.android.api.InternalLogger
import com.datadog.android.api.SdkCore
import com.datadog.android.api.feature.FeatureSdkCore
import com.datadog.android.core.InternalSdkCore
import com.datadog.android.core.configuration.Configuration
import com.datadog.android.privacy.TrackingConsent
import com.datadog.android.rum.GlobalRumMonitor
import com.datadog.android.rum.RumMonitor
import com.datadog.android.webview.WebViewTracking
import com.facebook.react.bridge.ReadableMap

/**
 * Internal object used to add internal testing.
 */
object DatadogSDKWrapperStorage {
    internal val onInitializedListeners: MutableList<(InternalSdkCore) -> Unit> = mutableListOf()
    private var core: InternalSdkCore? = null

    /**
     * Name of the Datadog core instance used by the React Native SDK.
     * `null` means the default instance.
     */
    @Volatile
    var instanceName: String? = null
        internal set

    /**
     * Returns the Datadog core instance used by the React Native SDK.
     * Use it instead of `Datadog.getInstance()`, so that the SDK never reads from or writes to
     * another instance (for example the host app's default instance in a brownfield app).
     * Before the instance is resolved, returns the SDK's no-op core.
     */
    fun getSdkCore(): SdkCore =
        Datadog.getInstance(if (isInstanceResolved) instanceName else UNRESOLVED_INSTANCE_NAME)

    /**
     * Never registered: `Datadog.getInstance` returns its no-op core for this name.
     */
    internal const val UNRESOLVED_INSTANCE_NAME = "_dd.reactnative.unresolved_instance"

    /**
     * True once the React Native SDK initialized its own core instance.
     */
    @Volatile
    internal var hasInitializedCore = false

    /**
     * True once initialization chose the core instance ([instanceName]).
     * Before that, the React Native SDK does not know which instance it uses, so it must not use any:
     * the default instance can belong to the host app in a brownfield app.
     */
    @Volatile
    internal var isInstanceResolved = false

    /**
     * Returns true if the core instance used by the React Native SDK is chosen and initialized.
     */
    internal fun isInitialized(): Boolean = isInstanceResolved && Datadog.isInitialized(instanceName)

    /**
     * True while the core instance initialized by the React Native SDK is running.
     * A later initialization (for example from JS after `initFromNative`) keeps this instance.
     */
    internal fun isCoreBound(): Boolean = hasInitializedCore && Datadog.isInitialized(instanceName)

    /**
     * Adds a Listener called when the core is initialized.
     */
    fun addOnInitializedListener(listener: (InternalSdkCore) -> Unit) {
        onInitializedListeners.add(listener)
    }

    /**
     * Exposed for testing purposes only.
     */
    fun notifyOnInitializedListeners(ddCore: InternalSdkCore) {
        for (listener in onInitializedListeners) {
            listener(ddCore)
        }
    }
}

internal class DatadogSDKWrapper : DatadogWrapper {
    override var bundleLogsWithRum = DefaultConfiguration.bundleLogsWithRum
    override var bundleLogsWithTraces = DefaultConfiguration.bundleLogsWithTraces

    // We use Kotlin backing field here to initialize once the telemetry proxy
    // and make sure it is only after SDK is initialized.
    private var webViewProxy: WebViewTracking._InternalWebViewProxy? = null
        get() {
            if (field == null && isInitialized()) {
                field = WebViewTracking._InternalWebViewProxy(DatadogSDKWrapperStorage.getSdkCore())
            }

            return field
        }

    override fun setVerbosity(level: Int) {
        Datadog.setVerbosity(level)
    }

    override fun initialize(
        context: Context,
        configuration: Configuration,
        consent: TrackingConsent
    ) {
        val core = Datadog.initialize(
            DatadogSDKWrapperStorage.instanceName,
            context,
            configuration,
            consent
        )
        // `core` is null when the initialization fails: do not throw into the host app.
        if (core is InternalSdkCore) {
            DatadogSDKWrapperStorage.isInstanceResolved = true
            DatadogSDKWrapperStorage.hasInitializedCore = true
            DatadogSDKWrapperStorage.notifyOnInitializedListeners(core)
        }
    }

    override fun setUserInfo(
        id: String,
        name: String?,
        email: String?,
        extraInfo: Map<String, Any?>
    ) {
        Datadog.setUserInfo(id, name, email, extraInfo, DatadogSDKWrapperStorage.getSdkCore())
    }

    override fun addUserExtraInfo(
        extraInfo: Map<String, Any?>
    ) {
        Datadog.addUserProperties(extraInfo, DatadogSDKWrapperStorage.getSdkCore())
    }

    override fun clearUserInfo() {
        Datadog.clearUserInfo(DatadogSDKWrapperStorage.getSdkCore())
    }

    override fun setAccountInfo(
        id: String,
        name: String?,
        extraInfo: Map<String, Any?>
    ) {
        Datadog.setAccountInfo(id, name, extraInfo, DatadogSDKWrapperStorage.getSdkCore())
    }

    override fun addAccountExtraInfo(
        extraInfo: Map<String, Any?>
    ) {
        Datadog.addAccountExtraInfo(extraInfo, DatadogSDKWrapperStorage.getSdkCore())
    }

    override fun clearAccountInfo() {
        Datadog.clearAccountInfo(DatadogSDKWrapperStorage.getSdkCore())
    }

    override fun addRumGlobalAttribute(key: String, value: Any?) {
        this.getRumMonitor().addAttribute(key, value)
    }

    override fun removeRumGlobalAttribute(key: String) {
        this.getRumMonitor().removeAttribute(key)
    }

    override fun addRumGlobalAttributes(attributes: Map<String, Any?>) {
        for (attribute in attributes) {
            this.addRumGlobalAttribute(attribute.key, attribute.value)
        }
    }

    override fun removeRumGlobalAttributes(keys: Array<String>) {
        for (key in keys) {
            this.removeRumGlobalAttribute(key)
        }
    }

    override fun setTrackingConsent(trackingConsent: TrackingConsent) {
        Datadog.setTrackingConsent(trackingConsent, DatadogSDKWrapperStorage.getSdkCore())
    }

    override fun consumeWebviewEvent(message: String) {
        webViewProxy?.consumeWebviewEvent(message)
    }

    override fun isInitialized(): Boolean {
        return DatadogSDKWrapperStorage.isInitialized()
    }

    override fun getRumMonitor(): RumMonitor {
        return GlobalRumMonitor.get(DatadogSDKWrapperStorage.getSdkCore())
    }

    override fun clearAllData() {
        return Datadog.clearAllData(DatadogSDKWrapperStorage.getSdkCore())
    }
}

