/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

package com.datadog.reactnative

import android.content.Context
import android.content.pm.ApplicationInfo
import com.datadog.android.api.context.DatadogContext
import com.datadog.android.api.feature.EventWriteScope
import com.datadog.android.api.feature.Feature
import com.datadog.android.api.feature.FeatureScope
import com.datadog.android.api.feature.FeatureSdkCore
import com.datadog.android.api.storage.EventBatchWriter
import com.datadog.android.api.storage.RawBatchEvent
import com.datadog.android.flags.Flags
import com.datadog.android.flags.FlagsConfiguration
import com.datadog.android.internal.time.TimeProvider
import com.datadog.tools.unit.toReadableMap
import com.facebook.react.bridge.JavaOnlyArray
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.bridge.Promise
import com.google.gson.JsonParser
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.mockito.kotlin.any
import org.mockito.kotlin.argumentCaptor
import org.mockito.kotlin.doAnswer
import org.mockito.kotlin.isNull
import org.mockito.kotlin.mock
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever

internal class DdFlagsExposurePayloadTest {
    @ParameterizedTest
    @ValueSource(strings = ["boolean", "integer", "float"])
    fun `M write the same exposure W trackEvaluation() with or without legacy metadata`(
        type: String
    ) {
        // The encoded adapter omits extraLogging; the plaintext adapter retains it.
        val core = mock<FeatureSdkCore>()
        val scope = mock<FeatureScope>()
        val writer = mock<EventBatchWriter>()
        val context = mock<Context>()
        val promise = mock<Promise>()
        val timeProvider = mock<TimeProvider>()
        whenever(timeProvider.getDeviceTimestampMillis()).thenReturn(1234L)
        whenever(context.applicationInfo).thenReturn(ApplicationInfo())
        whenever(core.internalLogger).thenReturn(mock())
        whenever(core.timeProvider).thenReturn(timeProvider)
        whenever(core.createSingleThreadExecutorService(any())).thenReturn(mock())
        whenever(core.createOkHttpCallFactory(any())).thenReturn(mock())
        whenever(core.getFeature(Feature.FLAGS_FEATURE_NAME)).thenReturn(scope)
        whenever(scope.unwrap<Feature>()).thenAnswer { registeredFeature }
        doAnswer { invocation ->
            registeredFeature = invocation.getArgument(0)
            registeredFeature.onInitialize(context)
            null
        }.whenever(core).registerFeature(any())
        doAnswer { invocation ->
            val callback = invocation.getArgument<(DatadogContext, EventWriteScope) -> Unit>(1)
            callback(mock()) { write -> write(writer) }
            null
        }.whenever(scope).withWriteContext(any(), any())

        val configuration = FlagsConfiguration.Builder()
            .trackEvaluations(false)
            .rumIntegrationEnabled(false)
            .build()
        Flags.enable(configuration, core)
        val implementation = DdFlagsImplementation(core)
        val value: Any = when (type) {
            "boolean" -> true
            "integer" -> 7
            else -> 3.14
        }
        val flag = mapOf(
            "key" to "flag",
            "value" to value,
            "variationType" to type,
            "variationValue" to value.toString(),
            "variationKey" to "on",
            "allocationKey" to "allocation",
            "reason" to "TARGETING_MATCH",
            "doLog" to true,
            "serialId" to "42"
        )
        for ((index, extraLogging) in listOf(
            mapOf("campaign" to "checkout", "cohort" to 7),
            emptyMap()
        ).withIndex()) {
            // A fresh native client/processor prevents exposure deduplication hiding a write.
            if (index > 0) Flags.enable(configuration, core)
            implementation.trackEvaluation(
                "client-$index",
                "flag",
                (flag + ("extraLogging" to extraLogging)).toWritableMap(
                    { JavaOnlyMap() },
                    { JavaOnlyArray() }
                ),
                "user-1",
                mapOf("country" to "US").toReadableMap(),
                promise
            )
        }

        val events = argumentCaptor<RawBatchEvent>()
        verify(writer, times(2)).write(events.capture(), isNull(), any())
        val expected = JsonParser.parseString(
            """
            {
                "timestamp": 1234,
                "allocation": {"key": "allocation"},
                "flag": {"key": "flag"},
                "variant": {"key": "on"},
                "serial_id": 42,
                "subject": {"id": "user-1", "attributes": {"country": "US"}}
            }
            """.trimIndent()
        )
        assertThat(events.allValues.map { JsonParser.parseString(String(it.data, Charsets.UTF_8)) })
            .containsExactly(expected, expected)
        verify(promise, times(2)).resolve(null)
    }

    private lateinit var registeredFeature: Feature
}
