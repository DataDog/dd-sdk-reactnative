/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

package com.datadog.reactnative

import android.content.Context
import com.datadog.android._InternalProxy
import java.io.File
import org.assertj.core.api.Assertions.assertThat
import org.json.JSONObject
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.junit.jupiter.MockitoSettings
import org.mockito.kotlin.doReturn
import org.mockito.kotlin.mock
import org.mockito.quality.Strictness

@ExtendWith(MockitoExtension::class)
@MockitoSettings(strictness = Strictness.LENIENT)
internal class RemoteConfigurationStoreTest {

    @Mock
    lateinit var mockContext: Context

    // region normalize, shared fixtures

    @ParameterizedTest
    @ValueSource(strings = ["valid", "unknownKeys", "invalidValues", "wrongPlatform", "notJson"])
    fun `M match the fixture expectation W normalize()`(fixtureName: String) {
        // Given
        val fixture = JSONObject(File(FIXTURES_DIR, "$fixtureName.json").readText())
        val document = fixture.get("document").let { if (it is String) it else it.toString() }
        val expected = fixture.opt("expected").takeIf { it is JSONObject } as JSONObject?

        // When
        val result = RemoteConfigurationStore.normalize(FAKE_ID, FAKE_SITE, document)

        // Then
        if (expected == null) {
            assertThat(result).isNull()
        } else {
            val expectedOutput = JSONObject(expected.toString())
                .put("id", FAKE_ID)
                .put("site", FAKE_SITE)
                .put("nativeApplied", JSONObject.NULL)
            assertThat(result).isNotNull
            assertThat(JSONObject(result.toString()).toMap()).isEqualTo(expectedOutput.toMap())
        }
    }

    // endregion

    // region normalize, edge cases

    @ParameterizedTest
    @ValueSource(strings = ["", " "])
    fun `M return null W normalize() {blank id}`(id: String) {
        assertThat(RemoteConfigurationStore.normalize(id, FAKE_SITE, MINIMAL_DOCUMENT)).isNull()
    }

    @ParameterizedTest
    @ValueSource(strings = ["", " "])
    fun `M return null W normalize() {blank site}`(site: String) {
        assertThat(RemoteConfigurationStore.normalize(FAKE_ID, site, MINIMAL_DOCUMENT)).isNull()
    }

    @ParameterizedTest
    @ValueSource(strings = ["[]", "\"react-native\"", "42", ""])
    fun `M return null W normalize() {document is not an object}`(document: String) {
        assertThat(RemoteConfigurationStore.normalize(FAKE_ID, FAKE_SITE, document)).isNull()
    }

    @Test
    fun `M keep only the identity W normalize() {no valid section}`() {
        // Given
        val document = JSONObject()
            .put("platform", "react-native")
            .put("rum", "not an object")
            .put("sessionReplay", JSONObject().put("unknown", 1))
            .toString()

        // When
        val result = RemoteConfigurationStore.normalize(FAKE_ID, FAKE_SITE, document)

        // Then
        assertThat(result?.toMap()).isEqualTo(
            mapOf("id" to FAKE_ID, "site" to FAKE_SITE, "nativeApplied" to null)
        )
    }

    // endregion

    // region constantsJson

    @Test
    fun `M return null W constantsJson() {no record}`() {
        // Given
        val testedStore = RemoteConfigurationStore { null }

        // When
        val result = testedStore.constantsJson(mockContext)

        // Then
        assertThat(result).isNull()
    }

    @Test
    fun `M return the normalized document W constantsJson() {record}`() {
        // Given
        val snapshot = mockSnapshot(MINIMAL_DOCUMENT)
        val testedStore = RemoteConfigurationStore { snapshot }

        // When
        val result = testedStore.constantsJson(mockContext)

        // Then
        assertThat(result).isNotNull
        assertThat(JSONObject(result!!).toMap()).isEqualTo(
            mapOf(
                "id" to FAKE_ID,
                "site" to FAKE_SITE,
                "nativeApplied" to null,
                "rum" to mapOf("trackInteractions" to true)
            )
        )
    }

    @Test
    fun `M read once and return the same value W constantsJson() {called twice}`() {
        // Given
        var readCount = 0
        val snapshot = mockSnapshot(MINIMAL_DOCUMENT)
        val testedStore = RemoteConfigurationStore {
            readCount++
            snapshot
        }

        // When
        val first = testedStore.constantsJson(mockContext)
        val second = testedStore.constantsJson(mockContext)

        // Then
        assertThat(second).isSameAs(first)
        assertThat(readCount).isEqualTo(1)
    }

    @Test
    fun `M read once W constantsJson() {no record, called twice}`() {
        // Given
        var readCount = 0
        val testedStore = RemoteConfigurationStore {
            readCount++
            null
        }

        // When
        testedStore.constantsJson(mockContext)
        val second = testedStore.constantsJson(mockContext)

        // Then
        assertThat(second).isNull()
        assertThat(readCount).isEqualTo(1)
    }

    @Test
    fun `M return null and not throw W constantsJson() {reader throws}`() {
        // Given
        val testedStore = RemoteConfigurationStore { throw IllegalStateException("fake error") }

        // When
        val result = testedStore.constantsJson(mockContext)

        // Then
        assertThat(result).isNull()
    }

    // endregion

    private fun mockSnapshot(document: String): _InternalProxy._RemoteConfigurationSnapshot = mock {
        on { remoteConfigurationId } doReturn FAKE_ID
        on { site } doReturn FAKE_SITE
        on { this.document } doReturn document
    }

    companion object {
        // Gradle runs unit tests from packages/core/android.
        private val FIXTURES_DIR = File("../src/sdk/__tests__/__fixtures__/remoteConfiguration")
        private const val FAKE_ID = "fake-rc-id"
        private const val FAKE_SITE = "us1"
        private const val MINIMAL_DOCUMENT =
            """{"platform":"react-native","rum":{"trackInteractions":true}}"""
    }
}
