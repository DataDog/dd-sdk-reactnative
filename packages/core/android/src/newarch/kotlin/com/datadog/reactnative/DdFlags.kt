/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

package com.datadog.reactnative

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

/** The entry point to use Datadog's Flags feature. */
class DdFlags(
    reactContext: ReactApplicationContext,
) : NativeDdFlagsSpec(reactContext) {
    private val implementation = DdFlagsImplementation()

    override fun getName(): String = DdFlagsImplementation.NAME

    /**
     * Enable the Flags feature with the provided configuration.
     * @param configuration The configuration for Flags.
     */
    @ReactMethod
    override fun enable(
        configuration: ReadableMap,
        promise: Promise,
    ) {
        implementation.enable(configuration, promise)
    }

    /**
     * Set the evaluation context for a specific client.
     * @param clientName The name of the client.
     * @param targetingKey The targeting key.
     * @param attributes The attributes for the evaluation context.
     */
    @ReactMethod
    override fun setEvaluationContext(
        clientName: String,
        targetingKey: String,
        attributes: ReadableMap,
        promise: Promise,
    ) {
        implementation.setEvaluationContext(clientName, targetingKey, attributes, promise)
    }

    @ReactMethod
    @Suppress("LongParameterList", "FunctionMaxLength")
    override fun setEvaluationContextWithUpdates(
        clientName: String,
        requestId: String,
        targetingKey: String,
        attributes: ReadableMap,
        promise: Promise,
    ) {
        implementation.setEvaluationContextWithUpdates(clientName, requestId, targetingKey, attributes, promise) { name, body ->
            reactApplicationContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(name, body.toWritableMap())
        }
    }

    @ReactMethod
    override fun addListener(eventName: String) {
        // The JavaScript subscription owns its lifetime; no native observer is allocated.
    }

    @ReactMethod
    override fun removeListeners(count: Double) {
        // The JavaScript subscription owns its lifetime; no native observer is allocated.
    }

    /**
     * Track the evaluation of a flag.
     * @param clientName The name of the client.
     * @param key The key of the flag.
     */
    @ReactMethod
    override fun trackEvaluation(
        clientName: String,
        key: String,
        rawFlag: ReadableMap,
        targetingKey: String,
        attributes: ReadableMap,
        promise: Promise,
    ) {
        implementation.trackEvaluation(clientName, key, rawFlag, targetingKey, attributes, promise)
    }
}
