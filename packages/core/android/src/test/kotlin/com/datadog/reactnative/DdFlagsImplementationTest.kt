/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

package com.datadog.reactnative

import com.datadog.android.Datadog
import com.datadog.android.api.SdkCore
import com.datadog.android.flags.Flags
import com.datadog.android.flags.FlagsClient
import com.datadog.android.flags.FlagsConfiguration
import com.datadog.android.flags._FlagsInternalProxy
import com.datadog.android.flags.model.EvaluationContext
import com.datadog.android.flags.model.UnparsedFlag
import com.datadog.tools.unit.toReadableMap
import com.facebook.react.bridge.JavaOnlyArray
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.bridge.Promise
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.api.extension.Extensions
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.ValueSource
import org.mockito.Mock
import org.mockito.Mockito
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.argumentCaptor
import org.mockito.kotlin.eq
import org.mockito.kotlin.mock
import org.mockito.kotlin.same
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.mockito.kotlin.verifyNoInteractions
import org.mockito.kotlin.verifyNoMoreInteractions
import org.mockito.kotlin.whenever

@Extensions(
    ExtendWith(MockitoExtension::class)
)
internal class DdFlagsImplementationTest {

    private val booleanFlag = mapOf("variationType" to "boolean", "variationValue" to "true")

    @Mock
    lateinit var mockPromise: Promise

    @Test
    fun `M not resolve SDK core W constructed`() {
        // Given
        val datadogMock = Mockito.mockStatic(Datadog::class.java)

        try {
            // When
            DdFlagsImplementation()

            // Then
            datadogMock.verifyNoInteractions()
        } finally {
            datadogMock.close()
        }
    }

    @Test
    fun `M resolve current SDK core W enable() called after construction`() {
        // Given
        val staleCore = mock<SdkCore>()
        val initializedCore = mock<SdkCore>()
        var currentCore = staleCore
        val configuration = mapOf("enabled" to true).toReadableMap()
        val datadogMock = Mockito.mockStatic(Datadog::class.java)
        val flagsMock = Mockito.mockStatic(Flags::class.java)

        try {
            datadogMock.`when`<SdkCore> { Datadog.getInstance() }.thenAnswer { currentCore }
            flagsMock.`when`<Unit> { Flags.enable(any<FlagsConfiguration>(), any()) }.then { }
            val testedImplementation = DdFlagsImplementation()
            currentCore = initializedCore

            // When
            testedImplementation.enable(configuration, mockPromise)

            // Then
            val flagsConfig = argumentCaptor<FlagsConfiguration>()
            flagsMock.verify { Flags.enable(flagsConfig.capture(), same(initializedCore)) }
            assertThat(flagsConfig.firstValue).extracting("customEvaluationEndpoint").isNull()
            verify(mockPromise).resolve(null)
        } finally {
            flagsMock.close()
            datadogMock.close()
        }
    }

    @ParameterizedTest
    @ValueSource(longs = [0L, 9_007_199_254_740_993L])
    fun `M preserve the serial ID W round tripping a flag through the bridge`(serialId: Long) {
        val flag = convertMapToUnparsedFlag(booleanFlag + ("serialId" to serialId))
        val snapshot = convertUnparsedFlagToMap("flag", flag)
            .toWritableMap({ JavaOnlyMap() }, { JavaOnlyArray() })
            .toMap()

        assertThat(snapshot["serialId"]).isEqualTo(serialId.toString())
        assertThat(convertMapToUnparsedFlag(snapshot).serialId).isEqualTo(serialId)
    }

    @Test
    fun `M omit the serial ID W a flag has a missing or malformed ID`() {
        for (input in listOf(booleanFlag, booleanFlag + ("serialId" to "1.5"))) {
            val flag = convertMapToUnparsedFlag(input)

            assertThat(flag.serialId).isNull()
            assertThat(convertUnparsedFlagToMap("flag", flag)).doesNotContainKey("serialId")
        }
    }

    @Test
    fun `M rebuild clients W enable() follows tracking`() {
        // Given
        val core = mock<SdkCore>()
        val fallback = mock<FlagsClient>()
        val enabledClient = mock<FlagsClient>()
        var enabled = false
        val proxyClients = mutableListOf<Any?>()
        val configuration = mapOf("enabled" to true).toReadableMap()
        val attributes = mapOf("country" to "US").toReadableMap()
        Mockito.mockStatic(Flags::class.java).use { flagsMock ->
            flagsMock.`when`<Unit> { Flags.enable(any<FlagsConfiguration>(), same(core)) }.then {
                enabled = true
                null
            }
            Mockito.mockConstruction(FlagsClient.Builder::class.java) { builder, _ ->
                whenever(builder.build()).thenAnswer { if (enabled) enabledClient else fallback }
            }.use { builders ->
                Mockito.mockConstruction(_FlagsInternalProxy::class.java) { _, context ->
                    proxyClients.add(context.arguments()[0])
                }.use { proxies ->
                    val testedImplementation = DdFlagsImplementation(core)

                    // When
                    testedImplementation.trackExposure(
                        "default",
                        "flag",
                        rawFlag(),
                        "user",
                        attributes,
                        mockPromise
                    )
                    testedImplementation.enable(configuration, mockPromise)
                    testedImplementation.trackExposure(
                        "default",
                        "flag",
                        rawFlag(),
                        "user",
                        attributes,
                        mockPromise
                    )
                    testedImplementation.trackRumEvaluation(
                        "default",
                        "flag",
                        "on",
                        "user",
                        attributes,
                        mockPromise
                    )
                    testedImplementation.trackEvaluation(
                        "default",
                        "flag",
                        rawFlag(),
                        "user",
                        attributes,
                        mockPromise
                    )

                    // Then
                    assertThat(builders.constructed()).hasSize(2)
                    assertThat(proxyClients).containsExactly(
                        fallback,
                        enabledClient,
                        enabledClient,
                        enabledClient
                    )
                    verify(proxies.constructed()[0]).trackFlagExposure(eq("flag"), any(), any())
                    verify(proxies.constructed()[1]).trackFlagExposure(eq("flag"), any(), any())
                    verify(proxies.constructed()[2]).trackFlagRumEvaluation(
                        eq("flag"),
                        eq("on"),
                        any()
                    )
                    verify(proxies.constructed()[3]).trackFlagSnapshotEvaluation(
                        eq("flag"),
                        any(),
                        any()
                    )
                    verify(mockPromise, times(5)).resolve(null)
                }
            }
        }
    }

    @Test
    fun `M forward separate endpoint overrides W enable()`() {
        val core = mock<SdkCore>()
        val configuration = mapOf(
            "enabled" to true,
            "customFlagsEndpoint" to "https://flags.example.com",
            "customExposureEndpoint" to "https://exposure.example.com",
            "customEvaluationEndpoint" to "https://evaluation.example.com"
        ).toReadableMap()

        Mockito.mockStatic(Flags::class.java).use { flagsMock ->
            DdFlagsImplementation(core).enable(configuration, mockPromise)

            val flagsConfig = argumentCaptor<FlagsConfiguration>()
            flagsMock.verify { Flags.enable(flagsConfig.capture(), same(core)) }
            assertThat(flagsConfig.firstValue).extracting("customFlagEndpoint")
                .isEqualTo("https://flags.example.com/precompute-assignments")
            assertThat(flagsConfig.firstValue).extracting("customExposureEndpoint")
                .isEqualTo("https://exposure.example.com/api/v2/exposures")
            assertThat(flagsConfig.firstValue).extracting("customEvaluationEndpoint")
                .isEqualTo("https://evaluation.example.com/api/v2/flagevaluation")
            verify(mockPromise).resolve(null)
        }
    }

    @Test
    fun `M preserve other endpoints W enable() with only an evaluation override`() {
        val core = mock<SdkCore>()
        val configuration = mapOf(
            "enabled" to true,
            "customEvaluationEndpoint" to "https://evaluation.example.com/proxy"
        ).toReadableMap()

        Mockito.mockStatic(Flags::class.java).use { flagsMock ->
            DdFlagsImplementation(core).enable(configuration, mockPromise)

            val flagsConfig = argumentCaptor<FlagsConfiguration>()
            flagsMock.verify { Flags.enable(flagsConfig.capture(), same(core)) }
            assertThat(flagsConfig.firstValue).extracting("customEvaluationEndpoint")
                .isEqualTo("https://evaluation.example.com/proxy/api/v2/flagevaluation")
            assertThat(flagsConfig.firstValue).extracting("customFlagEndpoint").isNull()
            assertThat(flagsConfig.firstValue).extracting("customExposureEndpoint").isNull()
            verify(mockPromise).resolve(null)
        }
    }

    @Test
    fun `M omit null attributes W buildEvaluationContext()`() {
        // Given
        val attributes = mapOf(
            "country" to "US",
            "age" to 42,
            "size" to null
        ).toReadableMap()

        // When
        val context = buildEvaluationContext("user", attributes)

        // Then
        assertThat(context.targetingKey).isEqualTo("user")
        assertThat(context.attributes).containsOnlyKeys("country", "age")
        assertThat(context.attributes["country"]).isEqualTo("US")
    }

    @Test
    fun `M only track exposure W trackExposure()`() {
        val client = mock<FlagsClient>()
        Mockito.mockConstruction(FlagsClient.Builder::class.java) { builder, _ ->
            whenever(builder.build()).thenReturn(client)
        }.use {
            Mockito.mockConstruction(_FlagsInternalProxy::class.java).use { proxies ->
                DdFlagsImplementation(mock()).trackExposure(
                    "tracking",
                    "flag",
                    mapOf(
                        "allocationKey" to "allocation",
                        "variationKey" to "on",
                        "doLog" to true,
                        "serialId" to "9007199254740993"
                    ).toReadableMap(),
                    "user",
                    mapOf("country" to "US").toReadableMap(),
                    mockPromise
                )
                val proxy = proxies.constructed().single()
                val flag = argumentCaptor<UnparsedFlag>()
                val context = argumentCaptor<EvaluationContext>()
                verify(proxy).trackFlagExposure(eq("flag"), flag.capture(), context.capture())
                assertThat(flag.firstValue.serialId).isEqualTo(9_007_199_254_740_993L)
                assertThat(flag.firstValue.variationKey).isEqualTo("on")
                assertThat(context.firstValue.targetingKey).isEqualTo("user")
                assertThat(context.firstValue.attributes).containsEntry("country", "US")
                verifyNoMoreInteractions(proxy)
                verifyNoInteractions(client)
                verify(mockPromise).resolve(null)
            }
        }
    }

    @Test
    fun `M only track evaluation W trackProtectedEvaluation()`() {
        val client = mock<FlagsClient>()
        Mockito.mockConstruction(FlagsClient.Builder::class.java) { builder, _ ->
            whenever(builder.build()).thenReturn(client)
        }.use {
            Mockito.mockConstruction(_FlagsInternalProxy::class.java).use { proxies ->
                DdFlagsImplementation(mock()).trackProtectedEvaluation(
                    "tracking",
                    "flag",
                    mapOf(
                        "allocationKey" to "allocation",
                        "variationKey" to "on",
                        "doLog" to true,
                        "serialId" to "9007199254740993"
                    ).toReadableMap(),
                    "user",
                    mapOf("country" to "US").toReadableMap(),
                    null,
                    false,
                    "telemetry-user",
                    mockPromise
                )
                val proxy = proxies.constructed().single()
                val flag = argumentCaptor<UnparsedFlag>()
                val context = argumentCaptor<EvaluationContext>()
                verify(proxy).trackFlagEvaluationEvent(
                    eq("flag"),
                    flag.capture(),
                    context.capture(),
                    eq(null),
                    eq(false),
                    eq("telemetry-user")
                )
                assertThat(flag.firstValue.allocationKey).isEqualTo("allocation")
                assertThat(context.firstValue.targetingKey).isEqualTo("user")
                verifyNoMoreInteractions(proxy)
                verifyNoInteractions(client)
                verify(mockPromise).resolve(null)
            }
        }
    }

    @Test
    fun `M forward missing assignment and error W trackProtectedEvaluation()`() {
        val client = mock<FlagsClient>()
        Mockito.mockConstruction(FlagsClient.Builder::class.java) { builder, _ ->
            whenever(builder.build()).thenReturn(client)
        }.use {
            Mockito.mockConstruction(_FlagsInternalProxy::class.java).use { proxies ->
                DdFlagsImplementation(mock()).trackProtectedEvaluation(
                    "tracking",
                    "missing",
                    null,
                    "user",
                    emptyMap<String, Any>().toReadableMap(),
                    "FLAG_NOT_FOUND",
                    false,
                    null,
                    mockPromise
                )
                val proxy = proxies.constructed().single()
                verify(proxy).trackFlagEvaluationEvent(
                    eq("missing"),
                    eq(null),
                    any(),
                    eq("FLAG_NOT_FOUND"),
                    eq(false),
                    eq(null)
                )
                verifyNoMoreInteractions(proxy)
                verifyNoInteractions(client)
                verify(mockPromise).resolve(null)
            }
        }
    }

    @Test
    fun `M only track RUM W trackRumEvaluation()`() {
        // Given
        val client = mock<FlagsClient>()
        Mockito.mockConstruction(FlagsClient.Builder::class.java) { builder, _ ->
            whenever(builder.build()).thenReturn(client)
        }.use {
            Mockito.mockConstruction(_FlagsInternalProxy::class.java).use { proxies ->
                // When
                DdFlagsImplementation(mock()).trackRumEvaluation(
                    "tracking",
                    "flag",
                    "on",
                    "user",
                    mapOf("country" to "US").toReadableMap(),
                    mockPromise
                )

                // Then
                val proxy = proxies.constructed().single()
                val context = argumentCaptor<EvaluationContext>()
                verify(proxy).trackFlagRumEvaluation(eq("flag"), eq("on"), context.capture())
                assertThat(context.firstValue.targetingKey).isEqualTo("user")
                assertThat(context.firstValue.attributes).containsEntry("country", "US")
                verifyNoMoreInteractions(proxy)
                verifyNoInteractions(client)
                verify(mockPromise).resolve(null)
            }
        }
    }

    @ParameterizedTest
    @CsvSource(
        "false, telemetry-user",
        "true, telemetry-user",
        "false, ''",
        "true, ''",
        "false,",
        "true,"
    )
    fun `M preserve privacy policy and original opt-out context W trackProtectedEvaluation()`(
        observeFullEvaluationData: Boolean,
        telemetryTargetingKey: String?
    ) {
        val client = mock<FlagsClient>()
        Mockito.mockConstruction(FlagsClient.Builder::class.java) { builder, _ ->
            whenever(builder.build()).thenReturn(client)
        }.use {
            Mockito.mockConstruction(_FlagsInternalProxy::class.java).use { proxies ->
                DdFlagsImplementation(mock()).trackProtectedEvaluation(
                    "tracking",
                    "flag",
                    rawFlag(),
                    "original-subject",
                    mapOf("dd_evaluation_telemetry_opt_out" to true).toReadableMap(),
                    null,
                    observeFullEvaluationData,
                    telemetryTargetingKey,
                    mockPromise
                )
                val proxy = proxies.constructed().single()
                val context = argumentCaptor<EvaluationContext>()
                verify(proxy).trackFlagEvaluationEvent(
                    eq("flag"),
                    any(),
                    context.capture(),
                    eq(null),
                    eq(observeFullEvaluationData),
                    eq(telemetryTargetingKey)
                )
                assertThat(context.firstValue.targetingKey).isEqualTo("original-subject")
                assertThat(context.firstValue.attributes)
                    .containsEntry("dd_evaluation_telemetry_opt_out", "true")
                verifyNoMoreInteractions(proxy)
                verifyNoInteractions(client)
                verify(mockPromise).resolve(null)
            }
        }
    }

    private fun rawFlag() = mapOf(
        "allocationKey" to "allocation",
        "variationKey" to "on",
        "variationType" to "boolean",
        "variationValue" to "true",
        "reason" to "TARGETING_MATCH",
        "doLog" to true,
        "serialId" to "9007199254740993"
    ).toReadableMap()
}
