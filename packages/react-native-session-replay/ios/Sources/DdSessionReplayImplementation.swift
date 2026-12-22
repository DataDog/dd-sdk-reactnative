/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import Foundation
@_spi(Internal) import DatadogSessionReplay
import DatadogCore
import DatadogInternal
import DatadogSDKReactNative
import React
#if SWIFT_PACKAGE
// Swift Package Manager builds the Objective-C text extraction wrappers as a separate module.
import DatadogSDKReactNativeSessionReplayText
#endif

internal struct SVGData: Codable {
    let offset: Int
    let length: Int
}

@objc
public class DdSessionReplayImplementation: NSObject {
    private lazy var sessionReplay: SessionReplayProtocol = sessionReplayProvider()
    private let sessionReplayProvider: () -> SessionReplayProtocol
    private let additionalNodeRecordersProvider: () -> [SessionReplayNodeRecorder]
    
    internal init(
        sessionReplayProvider: @escaping () -> SessionReplayProtocol,
        uiManager: RCTUIManager,
        fabricWrapper: RCTFabricWrapper,
        additionalNodeRecordersProvider: (() -> [SessionReplayNodeRecorder])? = nil
    ) {
        self.sessionReplayProvider = sessionReplayProvider
        self.additionalNodeRecordersProvider = additionalNodeRecordersProvider ?? {
            var svgMap: [String: SVGData] = [:]

            if let bundle = Bundle.ddSessionReplayResources,
               let url = bundle.url(forResource: "assets", withExtension: "json") {
                do {
                    let data = try Data(contentsOf: url)
                    let decoder = JSONDecoder()
                    svgMap = try decoder.decode([String: SVGData].self, from: data)
                } catch {
                    consolePrint("Failed to load or decode assets.json: \(error)", .debug)
                }
            }

            return [
                SvgViewRecorder(
                    uiManager: uiManager,
                    fabricWrapper: fabricWrapper,
                    svgMap: svgMap
                ),
                RCTTextViewRecorder(
                    uiManager: uiManager,
                    fabricWrapper: fabricWrapper
                )
            ]
        }
    }
    
    @objc
    public convenience init(bridge: RCTBridge) {
        self.init(
            sessionReplayProvider: { NativeSessionReplay() },
            uiManager: bridge.uiManager,
            fabricWrapper: RCTFabricWrapper()
        )
    }
    
    @objc
    public func enable(
        replaySampleRate: Double,
        customEndpoint: String,
        imagePrivacyLevel: NSString,
        touchPrivacyLevel: NSString,
        textAndInputPrivacyLevel: NSString,
        startRecordingImmediately: Bool,
        enableHeatmaps: Bool,
        enableCompositionTreeRecording: Bool,
        resolve: @escaping RCTPromiseResolve,
        reject: @escaping RCTPromiseReject
    ) -> Void {
        var customEndpointURL: URL? = nil
        if (customEndpoint != "") {
            customEndpointURL = URL(string: "\(customEndpoint)/api/v2/replay" as String)
        }
        
        var sessionReplayConfiguration = SessionReplay.Configuration(
            replaySampleRate: Float(replaySampleRate),
            textAndInputPrivacyLevel: convertTextAndInputPrivacy(textAndInputPrivacyLevel),
            imagePrivacyLevel: convertImagePrivacy(imagePrivacyLevel),
            touchPrivacyLevel: convertTouchPrivacy(touchPrivacyLevel),
            startRecordingImmediately: startRecordingImmediately,
            customEndpoint: customEndpointURL
        )

        if enableHeatmaps {
            sessionReplayConfiguration.featureFlags[.heatmaps] = true
        }

        if #available(iOS 13.0, tvOS 13.0, *), enableCompositionTreeRecording {
            sessionReplayConfiguration.featureFlags[.compositionTreeRecording] = true

            sessionReplayConfiguration.setCustomTextViewClasses(
                ["RCTParagraphTextView", "RCTParagraphComponentView", "RCTTextView"].compactMap(NSClassFromString)
            )

            if let svgViewClass = NSClassFromString("RNSVGSvgView") {
                sessionReplayConfiguration.setCustomImageSemantics { view in
                    guard view.isKind(of: svgViewClass) else {
                        return nil
                    }
                    // react-native-svg draws the SVG and any images it embeds into a single layer,
                    // so they can't be classified separately. The SVG counts as bundled, even when
                    // it embeds a remote image.
                    return .init(hasContent: view.layer.contents != nil, isBundled: true)
                }
            }
        } else {
            sessionReplayConfiguration.setAdditionalNodeRecorders(additionalNodeRecordersProvider())
        }
                
        sessionReplay.enable(with: sessionReplayConfiguration, in: DatadogSDKWrapper.shared.core)

        resolve(nil)
    }
    
    @objc
    public func startRecording(resolve: @escaping RCTPromiseResolve, reject: @escaping RCTPromiseReject) -> Void {
        sessionReplay.startRecording(in: DatadogSDKWrapper.shared.core)
        resolve(nil)
    }
    
    @objc
    public func stopRecording(resolve: @escaping RCTPromiseResolve, reject: @escaping RCTPromiseReject) -> Void {
        sessionReplay.stopRecording(in: DatadogSDKWrapper.shared.core)
        resolve(nil)
    }
    
    func convertImagePrivacy(_ imagePrivacy: NSString) -> ImagePrivacyLevel {
        switch imagePrivacy {
        case "MASK_NON_BUNDLED_ONLY":
            return .maskNonBundledOnly
        case "MASK_ALL":
            return .maskAll
        case "MASK_NONE":
            return .maskNone
        default:
            consolePrint("Unknown Session Replay Image Privacy Level given: \(imagePrivacy), using .maskAll as default.", .warn)
            return .maskAll
        }
    }
    
    func convertTouchPrivacy(_ touchPrivacy: NSString) -> TouchPrivacyLevel {
        switch touchPrivacy {
        case "SHOW":
            return .show
        case "HIDE":
            return .hide
        default:
            consolePrint("Unknown Session Replay Touch Privacy Level given: \(touchPrivacy), using .hide as default.", .warn)
            return .hide
        }
    }
    
    func convertTextAndInputPrivacy(_ textAndInputPrivacy: NSString) -> TextAndInputPrivacyLevel {
        switch textAndInputPrivacy {
        case "MASK_SENSITIVE_INPUTS":
            return .maskSensitiveInputs
        case "MASK_ALL_INPUTS":
            return .maskAllInputs
        case "MASK_ALL":
            return .maskAll
        default:
            consolePrint("Unknown Session Replay Text and Input Privacy Level given: \(textAndInputPrivacy), using .maskAll as default.", .warn)
            return .maskAll
        }
    }
}

internal protocol SessionReplayProtocol {
    func enable(
        with configuration: SessionReplay.Configuration,
        in core: DatadogCoreProtocol
    )
    
    func startRecording(in core: DatadogCoreProtocol)
    func stopRecording(in core: DatadogCoreProtocol)
}

internal class NativeSessionReplay: SessionReplayProtocol {
    func enable(with configuration: DatadogSessionReplay.SessionReplay.Configuration, in core: DatadogCoreProtocol) {
        SessionReplay.enable(with: configuration, in: core)
    }
    
    func startRecording(in core: any DatadogInternal.DatadogCoreProtocol) {
        SessionReplay.startRecording(in: core)
    }
    
    func stopRecording(in core: any DatadogInternal.DatadogCoreProtocol) {
        SessionReplay.stopRecording(in: core)
    }
}
