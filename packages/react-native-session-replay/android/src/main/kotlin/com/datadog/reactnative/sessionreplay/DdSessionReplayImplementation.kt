/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

package com.datadog.reactnative.sessionreplay

import android.annotation.SuppressLint
import com.datadog.android.api.feature.FeatureSdkCore
import com.datadog.android.sessionreplay.SessionReplayConfiguration
import com.datadog.android.sessionreplay._SessionReplayInternalProxy
import com.datadog.reactnative.DatadogSDKWrapperStorage
import com.datadog.reactnative.HeatmapActionHandler
import com.datadog.reactnative.sessionreplay.utils.text.TextViewUtils
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactContext

/**
 * The entry point to use Datadog's Session Replay feature.
 */
class DdSessionReplayImplementation(
    private val reactContext: ReactContext,
    private val sessionReplayProvider: () -> SessionReplayWrapper = {
        SessionReplaySDKWrapper()
    }
) {
    /**
     * Enable session replay and start recording session.
     * @param replaySampleRate The sample rate applied for session replay.
     * @param customEndpoint Custom server url for sending replay data.
     * @param privacySettings Defines the way visual elements should be masked.
     * @param startRecordingImmediately Whether the recording should start immediately when the feature is enabled.
     * @param enableHeatmaps Enables heatmap identifier computation.
     * @param enableCompositionTreeRecording Enables the Composition Tree recording pipeline.
     * @param androidAdaptiveCaptureSchedulingEnabled Enables experimental adaptive capture scheduling on Android.
     */
    @SuppressLint("VisibleForTests")
    @Suppress("LongParameterList", "UNUSED_PARAMETER")
    fun enable(
        replaySampleRate: Double,
        customEndpoint: String,
        privacySettings: SessionReplayPrivacySettings,
        startRecordingImmediately: Boolean,
        enableHeatmaps: Boolean,
        enableCompositionTreeRecording: Boolean,
        androidAdaptiveCaptureSchedulingEnabled: Boolean,
        promise: Promise
    ) {
        val sdkCore = DatadogSDKWrapperStorage.getSdkCore() as FeatureSdkCore
        val logger = sdkCore.internalLogger
        val textViewUtils = TextViewUtils.create(reactContext, logger)
        val internalCallback = ReactNativeInternalCallback(reactContext)
        val configurationBuilder = SessionReplayConfiguration.Builder(replaySampleRate.toFloat())
            .startRecordingImmediately(startRecordingImmediately)
            .setImagePrivacy(privacySettings.imagePrivacyLevel)
            .setTouchPrivacy(privacySettings.touchPrivacyLevel)
            .setTextAndInputPrivacy(privacySettings.textAndInputPrivacyLevel)
            .setHeatmapsEnabled(enableHeatmaps)
            .addExtensionSupport(ReactNativeSessionReplayExtensionSupport(textViewUtils, internalCallback))

        val internalProxy = _SessionReplayInternalProxy(configurationBuilder)
        internalProxy.setInternalCallback(internalCallback)
        internalProxy.setAdaptiveCaptureSchedulingEnabled(androidAdaptiveCaptureSchedulingEnabled)

        if (customEndpoint != "") {
            configurationBuilder.useCustomEndpoint(customEndpoint)
        }

        sessionReplayProvider().enable(configurationBuilder.build(), sdkCore)
        HeatmapActionHandler.heatmapsEnabled = enableHeatmaps

        promise.resolve(null)
    }

    /**
     * Manually start recording the current session.
     */
    fun startRecording(promise: Promise) {
        sessionReplayProvider().startRecording(
            DatadogSDKWrapperStorage.getSdkCore() as FeatureSdkCore
        )
        promise.resolve(null)
    }

    /**
     * Manually stop recording the current session.
     */
    fun stopRecording(promise: Promise) {
        sessionReplayProvider().stopRecording(
            DatadogSDKWrapperStorage.getSdkCore() as FeatureSdkCore
        )
        promise.resolve(null)
    }

    internal companion object {
        internal const val NAME = "DdSessionReplay"
    }
}
