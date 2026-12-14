/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

package com.datadog.reactnative

import android.content.Context
import com.datadog.android._InternalProxy
import org.json.JSONException
import org.json.JSONObject

/**
 * Exposes the React Native remote configuration document stored by the native SDK
 * as the `remoteConfiguration` constant of the `DdSdk` module.
 */
internal class RemoteConfigurationStore(
    private val reader: (Context) -> _InternalProxy._RemoteConfigurationSnapshot? = {
        _InternalProxy.readLastUsedRemoteConfiguration(it, null)
    }
) {
    @Volatile
    private var computed = false

    @Volatile
    private var memo: String? = null

    /**
     * Returns the normalized document as a JSON string, or null when there is none or it is invalid.
     * It is built on the first call and memoized for the lifetime of the process. Never throws.
     */
    fun constantsJson(context: Context): String? {
        if (!computed) {
            synchronized(this) {
                if (!computed) {
                    memo = readAndNormalize(context)
                    computed = true
                }
            }
        }
        return memo
    }

    @Suppress("TooGenericExceptionCaught")
    private fun readAndNormalize(context: Context): String? {
        return try {
            reader(context)?.let {
                normalize(it.remoteConfigurationId, it.site, it.document)?.toString()
            }
        } catch (ignored: Throwable) {
            null
        }
    }

    internal companion object {
        val shared = RemoteConfigurationStore()

        private const val PLATFORM = "react-native"
        private const val MAX_SAMPLE_RATE = 100.0

        private val isBoolean: (Any?) -> Boolean = { it is Boolean }
        private val isSampleRate: (Any?) -> Boolean = { it.finiteNumber()?.let { n -> n in 0.0..MAX_SAMPLE_RATE } == true }
        private val isNonNegative: (Any?) -> Boolean = { it.finiteNumber()?.let { n -> n >= 0.0 } == true }
        private val isPositive: (Any?) -> Boolean = { it.finiteNumber()?.let { n -> n > 0.0 } == true }
        private fun oneOf(vararg values: String): (Any?) -> Boolean = { it is String && it in values }

        private val SECTIONS: Map<String, Map<String, (Any?) -> Boolean>> = mapOf(
            "rum" to mapOf(
                "telemetrySampleRate" to isSampleRate,
                "trackInteractions" to isBoolean,
                "trackResources" to isBoolean,
                "trackErrors" to isBoolean,
                "trackFrustrations" to isBoolean,
                "trackBackgroundEvents" to isBoolean,
                "nativeCrashReportEnabled" to isBoolean,
                "trackNonFatalAnrs" to isBoolean,
                "trackWatchdogTerminations" to isBoolean,
                "trackMemoryWarnings" to isBoolean,
                "longTaskThresholdMs" to isNonNegative,
                "nativeLongTaskThresholdMs" to isNonNegative,
                "appHangThreshold" to isPositive,
                "vitalsUpdateFrequency" to oneOf("FREQUENT", "AVERAGE", "RARE", "NEVER")
            ),
            "sessionReplay" to mapOf(
                "replaySampleRate" to isSampleRate,
                "textAndInputPrivacyLevel" to oneOf("MASK_SENSITIVE_INPUTS", "MASK_ALL_INPUTS", "MASK_ALL"),
                "imagePrivacyLevel" to oneOf("MASK_NONE", "MASK_NON_BUNDLED_ONLY", "MASK_ALL"),
                "touchPrivacyLevel" to oneOf("SHOW", "HIDE")
            )
        )

        /**
         * Keeps only the known keys with valid values of a `react-native` document, and adds
         * the identity of the record. Returns null when the record or the document is unusable.
         */
        fun normalize(id: String, site: String, document: String): JSONObject? {
            val source = parseObject(document)
            if (id.isBlank() || site.isBlank() || source?.opt("platform") != PLATFORM) {
                return null
            }
            val result = JSONObject()
                .put("id", id)
                .put("site", site)
                .put("nativeApplied", JSONObject.NULL)
            SECTIONS.forEach { (sectionName, validators) ->
                source.optJSONObject(sectionName)
                    ?.let { keepValidValues(it, validators) }
                    ?.let { result.put(sectionName, it) }
            }
            return result
        }

        private fun keepValidValues(section: JSONObject, validators: Map<String, (Any?) -> Boolean>): JSONObject? {
            val kept = JSONObject()
            validators.forEach { (key, isValid) ->
                val value = section.opt(key)
                if (isValid(value)) {
                    kept.put(key, value)
                }
            }
            return kept.takeIf { it.length() > 0 }
        }

        private fun parseObject(document: String): JSONObject? {
            return try {
                JSONObject(document)
            } catch (ignored: JSONException) {
                null
            }
        }

        private fun Any?.finiteNumber(): Double? {
            return (this as? Number)?.toDouble()?.takeIf { it.isFinite() }
        }
    }
}
