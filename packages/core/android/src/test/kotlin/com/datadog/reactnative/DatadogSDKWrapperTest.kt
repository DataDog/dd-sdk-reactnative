/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

package com.datadog.reactnative

import android.content.Context
import com.datadog.android.Datadog
import com.datadog.android.api.SdkCore
import com.datadog.android.core.InternalSdkCore
import com.datadog.android.core.configuration.Configuration
import com.datadog.android.privacy.TrackingConsent
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.MockedStatic
import org.mockito.Mockito
import org.mockito.kotlin.any
import org.mockito.kotlin.anyOrNull
import org.mockito.kotlin.mock

internal class DatadogSDKWrapperTest {

    private lateinit var datadogMock: MockedStatic<Datadog>
    private val notifiedCores = mutableListOf<InternalSdkCore>()

    @BeforeEach
    fun `set up`() {
        datadogMock = Mockito.mockStatic(Datadog::class.java)
        DatadogSDKWrapperStorage.instanceName = null
        DatadogSDKWrapperStorage.hasInitializedCore = false
        DatadogSDKWrapperStorage.isInstanceResolved = false
        DatadogSDKWrapperStorage.onInitializedListeners.clear()
        DatadogSDKWrapperStorage.addOnInitializedListener { notifiedCores.add(it) }
    }

    @AfterEach
    fun `tear down`() {
        datadogMock.close()
        DatadogSDKWrapperStorage.onInitializedListeners.clear()
        DatadogSDKWrapperStorage.instanceName = null
        DatadogSDKWrapperStorage.hasInitializedCore = false
        DatadogSDKWrapperStorage.isInstanceResolved = false
    }

    @Test
    fun `M return false W isInitialized() {default instance running, not resolved}`() {
        // Given
        datadogMock.`when`<Boolean> { Datadog.isInitialized(null) }.thenReturn(true)

        // When
        val isInitialized = DatadogSDKWrapper().isInitialized()

        // Then
        assertThat(isInitialized).isFalse()
    }

    @Test
    fun `M return true W isInitialized() {default instance running, instance resolved}`() {
        // Given
        datadogMock.`when`<Boolean> { Datadog.isInitialized(null) }.thenReturn(true)
        DatadogSDKWrapperStorage.isInstanceResolved = true

        // When
        val isInitialized = DatadogSDKWrapper().isInitialized()

        // Then
        assertThat(isInitialized).isTrue()
    }

    @Test
    fun `M not return the default core W getSdkCore() {default instance running, not resolved}`() {
        // Given
        val hostCore = mock<SdkCore>()
        val noOpCore = mock<SdkCore>()
        datadogMock.`when`<SdkCore> { Datadog.getInstance(null) }.thenReturn(hostCore)
        datadogMock.`when`<SdkCore> {
            Datadog.getInstance(DatadogSDKWrapperStorage.UNRESOLVED_INSTANCE_NAME)
        }.thenReturn(noOpCore)

        // When
        val core = DatadogSDKWrapperStorage.getSdkCore()

        // Then
        assertThat(core).isSameAs(noOpCore)
    }

    @Test
    fun `M return the resolved core W getSdkCore() {instance resolved}`() {
        // Given
        val namedCore = mock<SdkCore>()
        datadogMock.`when`<SdkCore> { Datadog.getInstance("named") }.thenReturn(namedCore)
        DatadogSDKWrapperStorage.instanceName = "named"
        DatadogSDKWrapperStorage.isInstanceResolved = true

        // When
        val core = DatadogSDKWrapperStorage.getSdkCore()

        // Then
        assertThat(core).isSameAs(namedCore)
    }

    @Test
    fun `M notify listeners W initialize() {core initialized}`() {
        // Given
        val core = mock<InternalSdkCore>()
        datadogMock.`when`<Any?> {
            Datadog.initialize(
                anyOrNull(),
                any<Context>(),
                any<Configuration>(),
                any<TrackingConsent>()
            )
        }.thenReturn(core)

        // When
        DatadogSDKWrapper().initialize(mock(), mock(), TrackingConsent.GRANTED)

        // Then
        assertThat(notifiedCores).containsExactly(core)
        assertThat(DatadogSDKWrapperStorage.isInstanceResolved).isTrue()
        assertThat(DatadogSDKWrapperStorage.hasInitializedCore).isTrue()
    }

    @Test
    fun `M not throw W initialize() {initialization fails}`() {
        // Given
        datadogMock.`when`<Any?> {
            Datadog.initialize(
                anyOrNull(),
                any<Context>(),
                any<Configuration>(),
                any<TrackingConsent>()
            )
        }.thenReturn(null)

        // When
        DatadogSDKWrapper().initialize(mock(), mock(), TrackingConsent.GRANTED)

        // Then
        assertThat(notifiedCores).isEmpty()
        assertThat(DatadogSDKWrapperStorage.hasInitializedCore).isFalse()
    }
}
