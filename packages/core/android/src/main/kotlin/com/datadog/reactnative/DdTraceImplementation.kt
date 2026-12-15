/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

package com.datadog.reactnative

import com.datadog.android.trace.DatadogTracing
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableMap
import com.datadog.android.trace.api.scope.DatadogScope
import com.datadog.android.trace.api.span.DatadogSpan
import com.datadog.android.trace.api.tracer.DatadogTracer
import com.datadog.android.trace.GlobalDatadogTracer
import java.util.concurrent.TimeUnit

/**
 * The entry point to use Datadog's Trace feature.
 */
class DdTraceImplementation(
    private val tracerProvider: () -> DatadogTracer = {
        val tracer = DatadogTracing.newTracerBuilder(DatadogSDKWrapperStorage.getSdkCore()).build()
        if (DatadogSDKWrapperStorage.instanceName == null) {
            GlobalDatadogTracer.registerIfAbsent(tracer)
            GlobalDatadogTracer.get()
        } else {
            // The global tracer is shared by the whole process and can belong to another core:
            // a named instance keeps its own tracer and leaves the global one alone.
            tracer
        }
    }
) {
    private val spanMap: MutableMap<String, DatadogSpan> = mutableMapOf()
    private val scopeMap: MutableMap<String, DatadogScope> = mutableMapOf()

    // lazy here is on purpose. The thing is that this class will be instantiated even
    // before Sdk.initialize is called, but Tracer can be created only after SDK is initialized.
    private val tracer by lazy { tracerProvider.invoke() }

    /**
     * Start a span, and returns a unique identifier for the span.
     * @param operation The operation name of the span.
     * @param context The additional context to send.
     * @param timestampMs The timestamp when the operation started (in milliseconds). If not provided, current timestamp will be used.
     */
    fun startSpan(operation: String, context: ReadableMap, timestampMs: Double, promise: Promise) {
        val span = tracer.buildSpan(operation)
            .withStartTimestamp(TimeUnit.MILLISECONDS.toMicros(timestampMs.toLong()))
            .start()
        
        // This is required for traces to be able to be bundled with logs.
        val scope = tracer.activateSpan(span)
        val spanContext = span.context()

        span.setTags(context.toHashMap())
        span.setTags(GlobalState.globalAttributes)
        val spanId = spanContext.spanId.toString()

        spanMap[spanId] = span
        if (scope != null) {
            scopeMap[spanId] = scope
        }


        promise.resolve(spanId)
    }

    /**
     * Finish a started span.
     * @param spanId The unique identifier of the span.
     * @param context The additional context to send.
     * @param timestampMs The timestamp when the operation stopped (in milliseconds). If not provided, current timestamp will be used.
     */
    fun finishSpan(spanId: String, context: ReadableMap, timestampMs: Double, promise: Promise) {
        val scope = scopeMap.remove(spanId)
        scope?.close()

        val span = spanMap.remove(spanId)
        if (span == null) {
            promise.resolve(null)
            return
        }
        span.setTags(context.toHashMap())
        span.setTags(GlobalState.globalAttributes)
        span.finish(TimeUnit.MILLISECONDS.toMicros(timestampMs.toLong()))

        promise.resolve(null)
    }

    private fun DatadogSpan.setTags(tags: Map<String, Any?>) {
        for ((key, value) in tags) {
            when (value) {
                is Boolean -> setTag(key, value)
                is Number -> setTag(key, value)
                is String -> setTag(key, value)
                else -> setTag(key, value?.toString())
            }
        }
    }

    internal companion object {
        internal const val NAME = "DdTrace"
    }
}
