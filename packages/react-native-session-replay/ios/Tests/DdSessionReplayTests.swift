/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2019-2020 Datadog, Inc.
 */

import Foundation
import XCTest
@testable import DatadogSDKReactNativeSessionReplay
@_spi(Internal)
@testable import DatadogSessionReplay
import DatadogSDKReactNative
import DatadogInternal
import React

internal class DdSessionReplayTests: XCTestCase {
    private let imagePrivacyMap: [String: ImagePrivacyLevel] = [
        "MASK_ALL": .maskAll,
        "MASK_NON_BUNDLED_ONLY": .maskNonBundledOnly,
        "MASK_NONE": .maskNone
    ]

    private let touchPrivacyMap: [String: TouchPrivacyLevel] = [
        "SHOW": .show,
        "HIDE": .hide
    ]
    
    private let inputPrivacyMap: [String: TextAndInputPrivacyLevel] = [
        "MASK_ALL": .maskAll,
        "MASK_ALL_INPUTS": .maskAllInputs,
        "MASK_SENSITIVE_INPUTS": .maskSensitiveInputs
    ]
    
    private func mockResolve(args: Any?) {}
    private func mockReject(args: String?, arg: String?, err: Error?) {}
    
    override func setUp() {
        super.setUp()
        let mockDatadogCore = MockDatadogCore()
        CoreRegistry.register(default: mockDatadogCore)
    }

    override func tearDown() {
        CoreRegistry.unregisterDefault()
    }
 
    func testEnablesSessionReplayWithZeroReplaySampleRate() {
        let sessionReplayMock = MockSessionReplay()
        let uiManagerMock = MockUIManager()
        let fabricWrapperMock = MockFabricWrapper()
        
        guard
            let imagePrivacyLevel = imagePrivacyMap.keys.randomElement(),
            let imagePrivacy = imagePrivacyMap[imagePrivacyLevel],
            let touchPrivacyLevel = touchPrivacyMap.keys.randomElement(),
            let touchPrivacy = touchPrivacyMap[touchPrivacyLevel],
            let textAndInputPrivacyLevel = inputPrivacyMap.keys.randomElement(),
            let textAndInputPrivacy = inputPrivacyMap[textAndInputPrivacyLevel]
        else {
            XCTFail("Cannot retrieve privacy levels from maps")
            return
        }
        
        DdSessionReplayImplementation(
            sessionReplayProvider:{ sessionReplayMock },
            uiManager: uiManagerMock,
            fabricWrapper: fabricWrapperMock
        ).enable(
            replaySampleRate: 0,
            customEndpoint: "",
            imagePrivacyLevel: NSString(string: imagePrivacyLevel),
            touchPrivacyLevel: NSString(string: touchPrivacyLevel),
            textAndInputPrivacyLevel: NSString(string: textAndInputPrivacyLevel),
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: false,
            resolve: mockResolve,
            reject: mockReject)

        XCTAssertEqual(sessionReplayMock.calledMethods.first, .enable(
            replaySampleRate: 0.0,
            customEndpoint: nil,
            imagePrivacyLevel: imagePrivacy,
            touchPrivacyLevel: touchPrivacy,
            textAndInputPrivacyLevel: textAndInputPrivacy,
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: false
        ))
    }

    func testEnablesSessionReplayWithBadPrivacyLevels() {
        let sessionReplayMock = MockSessionReplay()
        let uiManagerMock = MockUIManager()
        let fabricWrapperMock = MockFabricWrapper()
    
        DdSessionReplayImplementation(
            sessionReplayProvider:{ sessionReplayMock },
            uiManager: uiManagerMock,
            fabricWrapper: fabricWrapperMock
        ).enable(
            replaySampleRate: 100,
            customEndpoint: "",
            imagePrivacyLevel: "BAD_VALUE",
            touchPrivacyLevel: "BAD_VALUE",
            textAndInputPrivacyLevel: "BAD_VALUE",
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: false,
            resolve: mockResolve,
            reject: mockReject)

        XCTAssertEqual(sessionReplayMock.calledMethods.first, .enable(
            replaySampleRate: 100.0,
            customEndpoint: nil,
            imagePrivacyLevel: .maskAll,
            touchPrivacyLevel: .hide,
            textAndInputPrivacyLevel: .maskAll,
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: false
        ))
    }

    func testEnablesSessionReplayWithCustomEndpoint() {
        let sessionReplayMock = MockSessionReplay()
        let uiManagerMock = MockUIManager()
        let fabricWrapperMock = MockFabricWrapper()
        
        guard
            let imagePrivacyLevel = imagePrivacyMap.keys.randomElement(),
            let imagePrivacy = imagePrivacyMap[imagePrivacyLevel],
            let touchPrivacyLevel = touchPrivacyMap.keys.randomElement(),
            let touchPrivacy = touchPrivacyMap[touchPrivacyLevel],
            let textAndInputPrivacyLevel = inputPrivacyMap.keys.randomElement(),
            let textAndInputPrivacy = inputPrivacyMap[textAndInputPrivacyLevel]
        else {
            XCTFail("Cannot retrieve privacy levels from maps")
            return
        }
        
        DdSessionReplayImplementation(
            sessionReplayProvider:{ sessionReplayMock },
            uiManager: uiManagerMock,
            fabricWrapper: fabricWrapperMock
        ).enable(
            replaySampleRate: 100,
            customEndpoint: "https://session-replay.example.com",
            imagePrivacyLevel: NSString(string: imagePrivacyLevel),
            touchPrivacyLevel: NSString(string: touchPrivacyLevel),
            textAndInputPrivacyLevel: NSString(string: textAndInputPrivacyLevel),
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: false,
            resolve: mockResolve,
            reject: mockReject)

        XCTAssertEqual(sessionReplayMock.calledMethods.first, .enable(
            replaySampleRate: 100.0,
            customEndpoint: URL(string: "https://session-replay.example.com/api/v2/replay"),
            imagePrivacyLevel: imagePrivacy,
            touchPrivacyLevel: touchPrivacy,
            textAndInputPrivacyLevel: textAndInputPrivacy,
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: false
        ))
    }

    @available(iOS 13.0, *)
    func testEnablesCompositionTreeRecordingFeatureFlag() {
        let sessionReplayMock = MockSessionReplay()

        DdSessionReplayImplementation(
            sessionReplayProvider: { sessionReplayMock },
            uiManager: MockUIManager(),
            fabricWrapper: MockFabricWrapper()
        ).enable(
            replaySampleRate: 100,
            customEndpoint: "",
            imagePrivacyLevel: "MASK_ALL",
            touchPrivacyLevel: "HIDE",
            textAndInputPrivacyLevel: "MASK_ALL",
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: true,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(sessionReplayMock.calledMethods.first, .enable(
            replaySampleRate: 100,
            customEndpoint: nil,
            imagePrivacyLevel: .maskAll,
            touchPrivacyLevel: .hide,
            textAndInputPrivacyLevel: .maskAll,
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: true
        ))
    }

    func testRequestsAdditionalNodeRecordersForDefaultRecording() {
        var didRequestAdditionalNodeRecorders = false

        DdSessionReplayImplementation(
            sessionReplayProvider: { MockSessionReplay() },
            uiManager: MockUIManager(),
            fabricWrapper: MockFabricWrapper(),
            additionalNodeRecordersProvider: {
                didRequestAdditionalNodeRecorders = true
                return []
            }
        ).enable(
            replaySampleRate: 100,
            customEndpoint: "",
            imagePrivacyLevel: "MASK_ALL",
            touchPrivacyLevel: "HIDE",
            textAndInputPrivacyLevel: "MASK_ALL",
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: false,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertTrue(didRequestAdditionalNodeRecorders)
    }

    @available(iOS 13.0, *)
    func testDoesNotRequestAdditionalNodeRecordersForCompositionTreeRecording() {
        var didRequestAdditionalNodeRecorders = false

        DdSessionReplayImplementation(
            sessionReplayProvider: { MockSessionReplay() },
            uiManager: MockUIManager(),
            fabricWrapper: MockFabricWrapper(),
            additionalNodeRecordersProvider: {
                didRequestAdditionalNodeRecorders = true
                return []
            }
        ).enable(
            replaySampleRate: 100,
            customEndpoint: "",
            imagePrivacyLevel: "MASK_ALL",
            touchPrivacyLevel: "HIDE",
            textAndInputPrivacyLevel: "MASK_ALL",
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: true,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertFalse(didRequestAdditionalNodeRecorders)
    }

    @available(iOS 13.0, *)
    func testRegistersReactNativeTextViewsForCompositionTreeRecording() {
        let textViewClassNames = ["RCTParagraphTextView", "RCTParagraphComponentView", "RCTTextView"]
        // The old-architecture example doesn't link the Fabric text views. Registering stand-ins
        // makes a mistyped class name fail this test.
        for name in textViewClassNames where NSClassFromString(name) == nil {
            objc_registerClassPair(objc_allocateClassPair(UIView.self, name, 0)!)
        }

        let configuration = enableCompositionTreeRecording()

        XCTAssertEqual(configuration?._customTextViewClasses.map(NSStringFromClass), textViewClassNames)
    }

    @MainActor
    @available(iOS 13.0, *)
    func testRecordsSVGViewsAsBundledImagesForCompositionTreeRecording() {
        let configuration = enableCompositionTreeRecording()
        let svgView = MockSVGView()
        svgView.layer.contents = UIGraphicsImageRenderer(size: CGSize(width: 1, height: 1)).image { _ in }.cgImage

        XCTAssertEqual(configuration?._customImageSemantics?(svgView), .init(hasContent: true, isBundled: true))
        XCTAssertNil(configuration?._customImageSemantics?(UIView()))
    }

    private func enableCompositionTreeRecording() -> SessionReplay.Configuration? {
        let sessionReplayMock = MockSessionReplay()

        DdSessionReplayImplementation(
            sessionReplayProvider: { sessionReplayMock },
            uiManager: MockUIManager(),
            fabricWrapper: MockFabricWrapper()
        ).enable(
            replaySampleRate: 100,
            customEndpoint: "",
            imagePrivacyLevel: "MASK_ALL",
            touchPrivacyLevel: "HIDE",
            textAndInputPrivacyLevel: "MASK_ALL",
            startRecordingImmediately: true,
            enableHeatmaps: false,
            enableCompositionTreeRecording: true,
            resolve: mockResolve,
            reject: mockReject
        )

        return sessionReplayMock.configuration
    }
}

// Stands in for react-native-svg's view, which the example app doesn't link.
@objc(RNSVGSvgView)
private class MockSVGView: UIView {}

private class MockSessionReplay: SessionReplayProtocol {
    enum CalledMethod: Equatable {
        case enable(
            replaySampleRate: Float,
            customEndpoint: URL?,
            imagePrivacyLevel: ImagePrivacyLevel,
            touchPrivacyLevel: TouchPrivacyLevel,
            textAndInputPrivacyLevel: TextAndInputPrivacyLevel,
            startRecordingImmediately: Bool,
            enableHeatmaps: Bool,
            enableCompositionTreeRecording: Bool
        )
        case startRecording
        case stopRecording
    }

    public var calledMethods = [CalledMethod]()
    private(set) var configuration: SessionReplay.Configuration?

    func enable(with configuration: SessionReplay.Configuration, in core: DatadogCoreProtocol) {
        self.configuration = configuration
        calledMethods.append(
            .enable(
                replaySampleRate: configuration.replaySampleRate,
                customEndpoint: configuration.customEndpoint,
                imagePrivacyLevel: configuration.imagePrivacyLevel,
                touchPrivacyLevel: configuration.touchPrivacyLevel,
                textAndInputPrivacyLevel: configuration.textAndInputPrivacyLevel,
                startRecordingImmediately: configuration.startRecordingImmediately,
                enableHeatmaps: configuration.featureFlags[.heatmaps] ?? false,
                enableCompositionTreeRecording: {
                    if #available(iOS 13.0, tvOS 13.0, *) {
                        return configuration.featureFlags[.compositionTreeRecording] ?? false
                    }
                    return false
                }()
            )
        )
    }
    
    func startRecording(in core: any DatadogInternal.DatadogCoreProtocol) {
        calledMethods.append(.startRecording)
    }
    
    func stopRecording(in core: any DatadogInternal.DatadogCoreProtocol) {
        calledMethods.append(.stopRecording)
    }
}

private class MockUIManager: RCTUIManager {}

private class MockFabricWrapper: RCTFabricWrapper {
    override func tryToExtractTextProperties(from view: UIView) -> RCTTextPropertiesWrapper? {
        return nil
    }
}

private class MockDatadogCore: DatadogCoreProtocol {
    var remoteConfiguration: RemoteConfiguration? { nil }

    func mostRecentModifiedFileAt(before: Date) throws -> Date? {
        return nil
    }
    
    func scope<T>(for featureType: T.Type) -> any DatadogInternal.FeatureScope where T : DatadogInternal.DatadogFeature {
        return NOPFeatureScope()
    }
    
    func feature<T>(named name: String, type: T.Type) -> T? {
        return nil
    }

    func register<T>(feature: T) throws where T : DatadogInternal.DatadogFeature {}
    func send(message: DatadogInternal.FeatureMessage, else fallback: @escaping () -> Void) {}
    func set<Context>(context: @escaping () -> Context?) where Context : DatadogInternal.AdditionalContext {}
}
