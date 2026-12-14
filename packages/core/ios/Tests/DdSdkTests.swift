/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2019-2020 Datadog, Inc.
 */

import Foundation
import XCTest

@testable import DatadogCore
@testable import DatadogCrashReporting
@testable import DatadogInternal
@testable import DatadogLogs
@testable @_spi(Experimental) import DatadogRUM
@testable import DatadogSDKReactNative
@testable import DatadogTrace

final class DispatchQueueMock: DispatchQueueType {
    func async(execute work: @escaping @convention(block) () -> Void) {
        work()
    }

    func isSameQueue(queue: DispatchQueueType) -> Bool {
        guard let queueAsMock = queue as? DispatchQueueMock else {
            return false
        }
        return self === queueAsMock
    }
}

class DdSdkTests: XCTestCase {
    var consoleMessage = ""

    private func mockResolve(args _: Any?) {}
    private func mockReject(args _: String?, arg _: String?, err _: Error?) {}

    override func tearDown() {
        DatadogSDKWrapper.shared.onSdkInitializedListeners = []
        Datadog.internalFlushAndDeinitialize()
        Datadog.internalFlushAndDeinitialize(instanceName: Self.embeddedInstanceName)
        DatadogSDKWrapper.shared.instanceName = CoreRegistry.defaultInstanceName
        DatadogSDKWrapper.shared.hasInitializedCore = false
        DatadogSDKWrapper.shared.isInstanceResolved = false
    }

    private static let embeddedInstanceName = "embedded-instance"

    private func makeSdkImplementation() -> DdSdkImplementation {
        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        )
    }

    func testSDKInitializationUsesDefaultInstanceWhenNoInstanceNameIsSet() {
        makeSdkImplementation().initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(DatadogSDKWrapper.shared.instanceName, CoreRegistry.defaultInstanceName)
        XCTAssertTrue(Datadog.isInitialized())
        XCTAssertFalse(Datadog.isInitialized(instanceName: Self.embeddedInstanceName))
    }

    func testSDKInitializationUsesNamedInstanceWhenInstanceNameIsSet() {
        makeSdkImplementation().initialize(
            configuration: .mockAny(instanceName: Self.embeddedInstanceName as NSString),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(DatadogSDKWrapper.shared.instanceName, Self.embeddedInstanceName)
        XCTAssertTrue(Datadog.isInitialized(instanceName: Self.embeddedInstanceName))
        XCTAssertFalse(Datadog.isInitialized())
    }

    func testSecondInitializationKeepsTheRunningNamedInstance() {
        // Given: the React Native SDK runs its named instance (for example after `initializeFromNative`)
        makeSdkImplementation().initialize(
            configuration: .mockAny(instanceName: Self.embeddedInstanceName as NSString),
            resolve: mockResolve,
            reject: mockReject
        )

        // When: JS initializes again without an instance name
        makeSdkImplementation().initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        // Then: the React Native SDK keeps its instance and does not create or attach to the default one
        XCTAssertEqual(DatadogSDKWrapper.shared.instanceName, Self.embeddedInstanceName)
        XCTAssertFalse(Datadog.isInitialized())
    }

    func testSecondInitializationKeepsAnAdoptedNamedInstance() {
        // Given: the named instance is already running, and the React Native SDK adopts it
        Datadog.initialize(
            with: Datadog.Configuration(clientToken: "mock-client-token", env: "mock-env"),
            trackingConsent: .granted,
            instanceName: Self.embeddedInstanceName
        )
        makeSdkImplementation().initialize(
            configuration: .mockAny(instanceName: Self.embeddedInstanceName as NSString),
            resolve: mockResolve,
            reject: mockReject
        )

        // When: JS initializes again without an instance name
        makeSdkImplementation().initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        // Then: the React Native SDK keeps the adopted instance, as on Android
        XCTAssertEqual(DatadogSDKWrapper.shared.instanceName, Self.embeddedInstanceName)
        XCTAssertFalse(Datadog.isInitialized())
    }

    func testListenersAreNotifiedWhenBindingAnotherRunningInstance() throws {
        // Given: the React Native SDK adopted a running named instance, which was then stopped
        Datadog.initialize(
            with: Datadog.Configuration(clientToken: "mock-client-token", env: "mock-env"),
            trackingConsent: .granted,
            instanceName: Self.embeddedInstanceName
        )
        makeSdkImplementation().initialize(
            configuration: .mockAny(instanceName: Self.embeddedInstanceName as NSString),
            resolve: mockResolve,
            reject: mockReject
        )
        Datadog.stopInstance(named: Self.embeddedInstanceName)

        // and the host app runs the default instance
        Datadog.initialize(
            with: Datadog.Configuration(clientToken: "host-token", env: "host-env"),
            trackingConsent: .granted
        )
        let hostCore = try XCTUnwrap(CoreRegistry.default as? DatadogCore)
        var notifiedCores: [DatadogCoreProtocol] = []
        DatadogSDKWrapper.shared.addOnSdkInitializedListener { notifiedCores.append($0) }

        // When: JS initializes without an instance name
        makeSdkImplementation().initialize(configuration: .mockAny(), resolve: mockResolve, reject: mockReject)

        // Then: the listeners get the newly bound instance
        XCTAssertEqual(notifiedCores.count, 1)
        XCTAssertTrue(notifiedCores.first as? DatadogCore === hostCore)
    }

    func testEmptyInstanceNameUsesDefaultInstance() {
        makeSdkImplementation().initialize(
            configuration: .mockAny(instanceName: ""),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(DatadogSDKWrapper.shared.instanceName, CoreRegistry.defaultInstanceName)
        XCTAssertTrue(Datadog.isInitialized())
    }

    func testHostCanInitializeDefaultInstanceAfterNamedInstance() throws {
        // Given: the React Native SDK initialized first, with its own instance name
        makeSdkImplementation().initialize(
            configuration: .mockAny(instanceName: Self.embeddedInstanceName as NSString),
            resolve: mockResolve,
            reject: mockReject
        )

        // When: the host app initializes the default instance
        Datadog.initialize(
            with: Datadog.Configuration(clientToken: "host-token", env: "host-env"),
            trackingConsent: .granted
        )

        // Then: both instances run side by side
        XCTAssertTrue(Datadog.isInitialized())
        let hostCore = try XCTUnwrap(CoreRegistry.default as? DatadogCore)
        let rnCore = try XCTUnwrap(CoreRegistry.instance(named: Self.embeddedInstanceName) as? DatadogCore)
        XCTAssertFalse(rnCore === hostCore)
    }

    func testNamedInstanceIsIsolatedFromHostDefaultInstance() throws {
        // Given: the host app initialized the default instance first
        Datadog.initialize(
            with: Datadog.Configuration(clientToken: "host-token", env: "host-env"),
            trackingConsent: .granted
        )
        let hostCore = try XCTUnwrap(CoreRegistry.default as? DatadogCore)

        // When: the React Native SDK initializes with its own instance name
        let sdk = makeSdkImplementation()
        sdk.initialize(
            configuration: .mockAny(instanceName: Self.embeddedInstanceName as NSString),
            resolve: mockResolve,
            reject: mockReject
        )
        sdk.setUserInfo(
            userInfo: NSDictionary(dictionary: ["id": "rn-user"]),
            resolve: mockResolve,
            reject: mockReject
        )

        // Then: the React Native SDK does not attach to the host instance
        XCTAssertTrue(Datadog.isInitialized(instanceName: Self.embeddedInstanceName))
        XCTAssertTrue(CoreRegistry.default as? DatadogCore === hostCore)

        let rnCore = try XCTUnwrap(CoreRegistry.instance(named: Self.embeddedInstanceName) as? DatadogCore)
        XCTAssertFalse(rnCore === hostCore)
        XCTAssertEqual(rnCore.contextProvider.read().userInfo?.id, "rn-user")
        XCTAssertNil(hostCore.contextProvider.read().userInfo?.id)
    }

    func testWrapperDoesNotUseHostDefaultInstanceBeforeInitialization() {
        // Given: the host app initialized the default instance, the React Native SDK is not initialized yet
        Datadog.initialize(
            with: Datadog.Configuration(clientToken: "host-token", env: "host-env"),
            trackingConsent: .granted
        )

        // Then: the React Native SDK does not know its instance yet, so it uses none
        XCTAssertFalse(DatadogSDKWrapper.shared.isInitialized)
        XCTAssertTrue(DatadogSDKWrapper.shared.core is NOPDatadogCore)
    }

    func testListenersAreNotifiedWhenReusingHostDefaultInstance() throws {
        // Given: the host app initialized the default instance first
        Datadog.initialize(
            with: Datadog.Configuration(clientToken: "host-token", env: "host-env"),
            trackingConsent: .granted
        )
        let hostCore = try XCTUnwrap(CoreRegistry.default as? DatadogCore)
        var notifiedCores: [DatadogCoreProtocol] = []
        DatadogSDKWrapper.shared.addOnSdkInitializedListener { notifiedCores.append($0) }

        // When: the React Native SDK initializes without an instance name
        makeSdkImplementation().initialize(configuration: .mockAny(), resolve: mockResolve, reject: mockReject)

        // Then: listeners waiting for initialization get the shared default instance once
        XCTAssertTrue(DatadogSDKWrapper.shared.isInitialized)
        XCTAssertEqual(notifiedCores.count, 1)
        XCTAssertTrue(notifiedCores.first as? DatadogCore === hostCore)
    }

    func testSDKInitialization() {
        let originalConsolePrint = consolePrint
        defer {
            consolePrint = originalConsolePrint
            self.consoleMessage = ""
        }

        consolePrint = { [weak self] msg, _ in
            self?.consoleMessage += msg
        }

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(consoleMessage, "")

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(
            consoleMessage, "Datadog SDK is already initialized, skipping initialization.")
    }

    func testResolvesPromiseAfterInitializationIsDone() throws {
        let bridge = DispatchQueueMock()
        let mockJSRefreshRateMonitor = MockJSRefreshRateMonitor()
        let mockListener = MockOnSdkInitializedListener()
        DatadogSDKWrapper.shared.addOnSdkInitializedListener(listener: mockListener.listener)

        let expectation = self.expectation(description: "Listener is called when promise resolves")
        func mockPromiseResolve(_: Any?) {
            expectation.fulfill()
        }

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueue.main,
            jsDispatchQueue: bridge,
            jsRefreshRateMonitor: mockJSRefreshRateMonitor,
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: .mockAny(),
            resolve: mockPromiseResolve,
            reject: mockReject
        )

        waitForExpectations(timeout: 0.5, handler: nil)
    }
        
    func testBuildConfigurationNoUIKitViewsByDefault() {
        let configuration: DdSdkConfiguration = .mockAny()

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertNil(ddConfig.uiKitViewsPredicate)
    }

    func testBuildConfigurationUIKitViewsTrackingDisabled() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.nativeViewTracking = false
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertNil(ddConfig.uiKitViewsPredicate)
    }

    func testBuildConfigurationUIKitViewsTrackingEnabled() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.nativeViewTracking = true
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertNotNil(ddConfig.uiKitViewsPredicate)
    }

    func testBuildConfigurationNoUIKitUserActionsByDefault() {
        let configuration: DdSdkConfiguration = .mockAny()

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertNil(ddConfig.uiKitActionsPredicate)
    }

    func testBuildConfigurationUIKitUserActionsTrackingDisabled() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.nativeInteractionTracking = false
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertNil(ddConfig.uiKitActionsPredicate)
    }

    func testBuildConfigurationUIKitUserActionsTrackingEnabled() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.nativeInteractionTracking = true
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertNotNil(ddConfig.uiKitActionsPredicate)
    }

    func testSDKInitializationWithVerbosityDebug() {
        let validConfiguration: NSDictionary = .mockAny(verbosity: "debug")

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: validConfiguration,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(Datadog.verbosityLevel, CoreLoggerLevel.debug)
    }

    func testSDKInitializationWithVerbosityInfo() {
        let validConfiguration: NSDictionary = .mockAny(verbosity: "info")

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: validConfiguration,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(Datadog.verbosityLevel, CoreLoggerLevel.debug)
    }

    func testSDKInitializationWithVerbosityWarn() {
        let validConfiguration: NSDictionary = .mockAny(verbosity: "warn")

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: validConfiguration,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(Datadog.verbosityLevel, CoreLoggerLevel.warn)
    }

    func testSDKInitializationWithVerbosityError() {
        let validConfiguration: NSDictionary = .mockAny(verbosity: "error")

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: validConfiguration,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(Datadog.verbosityLevel, CoreLoggerLevel.error)
    }

    func testSDKInitializationWithVerbosityNil() {
        let validConfiguration: NSDictionary = .mockAny()

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: validConfiguration,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertNil(Datadog.verbosityLevel)
    }

    func testSDKInitializationWithVerbosityUnknown() {
        let validConfiguration: NSDictionary = .mockAny(verbosity: "foo")

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: validConfiguration,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertNil(Datadog.verbosityLevel)
    }

    func testSDKInitializationWithOnInitializedCallback() {
        var isInitialized = false
        var coreFromCallback: DatadogCoreProtocol? = nil
        DatadogSDKWrapper.shared.addOnSdkInitializedListener(listener: {
            core in
            coreFromCallback = core
            isInitialized = Datadog.isInitialized()
        })

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertTrue(isInitialized)
    }

    func testEnableAllFeatures() {
        let core = MockDatadogCore()
        CoreRegistry.register(default: core)
        DatadogSDKWrapper.shared.resolveInstance(named: CoreRegistry.defaultInstanceName)
        defer { CoreRegistry.unregisterDefault() }

        let configuration: DdSdkConfiguration = .mockAny()

        DdSdkNativeInitialization().enableFeatures(
            sdkConfiguration: configuration
        )

        XCTAssertNotNil(core.features[RUMFeature.name])
        XCTAssertNotNil(core.features[LogsFeature.name])
        XCTAssertNotNil(core.features[TraceFeature.name])
    }

    func testBuildConfigurationDefaultEndpoint() {
        let configuration: DdSdkConfiguration = .mockAny()

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .us1)
    }

    func testBuildConfigurationUSEndpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "US")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .us1)
    }

    func testBuildConfigurationUS1Endpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "US1")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .us1)
    }

    func testBuildConfigurationUS3Endpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "US3")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .us3)
    }

    func testBuildConfigurationUS5Endpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "US5")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .us5)
    }

    func testBuildConfigurationUS1FEDEndpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "US1_FED")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .us1_fed)
    }

    func testBuildConfigurationUS2FEDEndpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "US2_FED")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .us2_fed)
    }

    func testBuildConfigurationGOVEndpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "GOV")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .us1_fed)
    }

    func testBuildConfigurationEUEndpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "EU")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .eu1)
    }

    func testBuildConfigurationEU1Endpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "EU1")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .eu1)
    }

    func testBuildConfigurationAP1Endpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "AP1")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .ap1)
    }

    func testBuildConfigurationAP2Endpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "AP2")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .ap2)
    }

    func testBuildConfigurationUK1Endpoint() {
        let configuration: DdSdkConfiguration = .mockAny(site: "UK1")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.site, .uk1)
    }

    func testBuildConfigurationAdditionalConfig() {
        let configuration: DdSdkConfiguration = .mockAny(additionalConfiguration: [
            "foo": "test", "bar": 42,
        ])

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        // swiftlint:disable force_cast
        XCTAssertEqual(ddConfig.additionalConfiguration["foo"] as! String, "test")
        XCTAssertEqual(ddConfig.additionalConfiguration["bar"] as! Int, 42)
        // swiftlint:enable force_cast
    }

    func testBuildConfigurationWithNilServiceNameByDefault() {
        let configuration: DdSdkConfiguration = .mockAny()

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertNil(ddConfig.service)
    }

    func testBuildConfigurationWithServiceName() {
        let configuration: DdSdkConfiguration = .mockAny(service: "com.example.app")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.service, "com.example.app")
    }

    func testBuildConfigurationNoCrashReportByDefault() {
        let core = MockDatadogCore()
        let rumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.nativeCrashReportEnabled = nil
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        DdSdkNativeInitialization().enableFeatures(
            sdkConfiguration: configuration
        )

        XCTAssertNil(core.features[CrashReportingFeature.name])
    }

    func testBuildConfigurationNoCrashReport() {
        let core = MockDatadogCore()
        let rumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.nativeCrashReportEnabled = false
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        DdSdkNativeInitialization().enableFeatures(
            sdkConfiguration: configuration
        )

        XCTAssertNil(core.features[CrashReportingFeature.name])
    }

    func testBuildConfigurationWithCrashReport() {
        let core = MockDatadogCore()
        CoreRegistry.register(default: core)
        DatadogSDKWrapper.shared.resolveInstance(named: CoreRegistry.defaultInstanceName)
        defer { CoreRegistry.unregisterDefault() }

        let rumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.nativeCrashReportEnabled = true
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        DdSdkNativeInitialization().enableFeatures(
            sdkConfiguration: configuration
        )

        XCTAssertNotNil(core.features[CrashReportingFeature.name])
    }

    func testBuildConfigurationWithVersionSuffix() {
        let configuration: DdSdkConfiguration = .mockAny(additionalConfiguration: [
            "_dd.version_suffix": ":codepush-3"
        ])

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration,
            defaultAppVersion: "1.2.3"
        )

        XCTAssertEqual(
            ddConfig.additionalConfiguration["_dd.version"] as! String, "1.2.3:codepush-3")
    }

    func testBuildConfigurationFrustrationTrackingEnabledByDefault() {
        let configuration: DdSdkConfiguration = .mockAny()

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.trackFrustrations, true)
    }

    func testBuildConfigurationFrustrationTrackingEnabledExplicitly() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.trackFrustrations = true
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.trackFrustrations, true)
    }

    func testBuildConfigurationFrustrationTrackingDisabled() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.trackFrustrations = false
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.trackFrustrations, false)
    }

    func testSetUserInfo() throws {
        let bridge = DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        )
        bridge.initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        bridge.setUserInfo(
            userInfo: NSDictionary(
                dictionary: [
                    "id": "id_123",
                    "name": "John Doe",
                    "email": "john@doe.com",
                    "extraInfo": [
                        "extra-info-1": 123,
                        "extra-info-2": "abc",
                        "extra-info-3": true,
                        "extra-info-4": [
                            "nested-extra-info-1": 456
                        ],
                    ],
                ]
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        let ddContext = try XCTUnwrap(CoreRegistry.default as? DatadogCore).contextProvider.read()
        let userInfo = try XCTUnwrap(ddContext.userInfo)

        XCTAssertEqual(userInfo.id, "id_123")
        XCTAssertEqual(userInfo.name, "John Doe")
        XCTAssertEqual(userInfo.email, "john@doe.com")
        XCTAssertEqual(userInfo.extraInfo["extra-info-1"] as? Int64, 123)
        XCTAssertEqual(userInfo.extraInfo["extra-info-2"] as? String, "abc")
        XCTAssertEqual(userInfo.extraInfo["extra-info-3"] as? Bool, true)

        if let extraInfo4Encodable = userInfo.extraInfo["extra-info-4"]
            as? AnyEncodable,
            let extraInfo4Dict = extraInfo4Encodable.value as? [String: Int]
        {
            XCTAssertEqual(extraInfo4Dict, ["nested-extra-info-1": 456])
        } else {
            XCTFail("extra-info-4 is not of expected type or value")
        }
    }

    func testAddUserExtraInfo() throws {
        let bridge = DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        )
        bridge.initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        bridge.setUserInfo(
            userInfo: NSDictionary(
                dictionary: [
                    "id": "id_123",
                    "name": "John Doe",
                    "email": "john@doe.com",
                    "extraInfo": [
                        "extra-info-1": 123
                    ],
                ]
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        bridge.addUserExtraInfo(
            extraInfo: NSDictionary(
                dictionary: [
                    "extra-info-2": "abc",
                    "extra-info-3": true,
                    "extra-info-4": [
                        "nested-extra-info-1": 456
                    ],
                ]
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        let ddContext = try XCTUnwrap(CoreRegistry.default as? DatadogCore).contextProvider.read()
        let userInfo = try XCTUnwrap(ddContext.userInfo)

        XCTAssertEqual(userInfo.id, "id_123")
        XCTAssertEqual(userInfo.name, "John Doe")
        XCTAssertEqual(userInfo.email, "john@doe.com")
        XCTAssertEqual(userInfo.extraInfo["extra-info-1"] as? Int64, 123)
        XCTAssertEqual(userInfo.extraInfo["extra-info-2"] as? String, "abc")
        XCTAssertEqual(userInfo.extraInfo["extra-info-3"] as? Bool, true)

        if let extraInfo4Encodable = userInfo.extraInfo["extra-info-4"]
            as? AnyEncodable,
            let extraInfo4Dict = extraInfo4Encodable.value as? [String: Int]
        {
            XCTAssertEqual(extraInfo4Dict, ["nested-extra-info-1": 456])
        } else {
            XCTFail("extra-info-4 is not of expected type or value")
        }
    }

    func testClearUserInfo() throws {
        let bridge = DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        )
        bridge.initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        bridge.setUserInfo(
            userInfo: NSDictionary(
                dictionary: [
                    "id": "id_123",
                    "name": "John Doe",
                    "email": "john@doe.com",
                    "extraInfo": [
                        "extra-info-1": 123,
                        "extra-info-2": "abc",
                        "extra-info-3": true,
                        "extra-info-4": [
                            "nested-extra-info-1": 456
                        ],
                    ],
                ]
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        var ddContext = try XCTUnwrap(CoreRegistry.default as? DatadogCore).contextProvider.read()
        var userInfo = try XCTUnwrap(ddContext.userInfo)

        XCTAssertEqual(userInfo.id, "id_123")
        XCTAssertEqual(userInfo.name, "John Doe")
        XCTAssertEqual(userInfo.email, "john@doe.com")
        XCTAssertEqual(userInfo.extraInfo["extra-info-1"] as? Int64, 123)
        XCTAssertEqual(userInfo.extraInfo["extra-info-2"] as? String, "abc")
        XCTAssertEqual(userInfo.extraInfo["extra-info-3"] as? Bool, true)

        if let extraInfo4Encodable = userInfo.extraInfo["extra-info-4"]
            as? AnyEncodable,
            let extraInfo4Dict = extraInfo4Encodable.value as? [String: Int]
        {
            XCTAssertEqual(extraInfo4Dict, ["nested-extra-info-1": 456])
        } else {
            XCTFail("extra-info-4 is not of expected type or value")
        }

        bridge.clearUserInfo(resolve: mockResolve, reject: mockReject)

        ddContext = try XCTUnwrap(CoreRegistry.default as? DatadogCore).contextProvider.read()
        userInfo = try XCTUnwrap(ddContext.userInfo)

        XCTAssertEqual(userInfo.id, nil)
        XCTAssertEqual(userInfo.name, nil)
        XCTAssertEqual(userInfo.email, nil)
        XCTAssertEqual(userInfo.extraInfo["extra-info-1"] as? Int64, nil)
        XCTAssertEqual(userInfo.extraInfo["extra-info-2"] as? String, nil)
        XCTAssertEqual(userInfo.extraInfo["extra-info-3"] as? Bool, nil)
        XCTAssertEqual(userInfo.extraInfo["extra-info-4"] as? [String: Int], nil)
    }

    func testAddingAttribute() {
        let rumMonitorMock = MockRUMMonitor()
        let bridge = DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { nil }
        )
        bridge.initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        bridge.addAttribute(
            key: "attribute-1", value: NSDictionary(dictionary: ["value": 123]),
            resolve: mockResolve, reject: mockReject)
        bridge.addAttribute(
            key: "attribute-2", value: NSDictionary(dictionary: ["value": "abc"]),
            resolve: mockResolve, reject: mockReject)
        bridge.addAttribute(
            key: "attribute-3", value: NSDictionary(dictionary: ["value": true]),
            resolve: mockResolve, reject: mockReject)

        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-1"] as? Int64, 123)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-2"] as? String, "abc")
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-3"] as? Bool, true)

        XCTAssertEqual(GlobalState.globalAttributes["attribute-1"] as? Int64, 123)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-2"] as? String, "abc")
        XCTAssertEqual(GlobalState.globalAttributes["attribute-3"] as? Bool, true)

        GlobalState.globalAttributes.removeAll()
    }

    func testRemovingAttribute() {
        let rumMonitorMock = MockRUMMonitor()
        let bridge = DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { nil }
        )

        bridge.initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        bridge.addAttributes(
            attributes: NSDictionary(
                dictionary: [
                    "attribute-1": 123,
                    "attribute-2": "abc",
                ]
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-1"] as? Int64, 123)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-2"] as? String, "abc")

        XCTAssertEqual(GlobalState.globalAttributes["attribute-1"] as? Int64, 123)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-2"] as? String, "abc")

        bridge.removeAttribute(key: "attribute-1", resolve: mockResolve, reject: mockReject)

        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-1"] as? Int64, nil)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-2"] as? String, "abc")

        XCTAssertEqual(GlobalState.globalAttributes["attribute-1"] as? Int64, nil)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-2"] as? String, "abc")

        bridge.removeAttribute(key: "attribute-2", resolve: mockResolve, reject: mockReject)

        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-1"] as? Int64, nil)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-2"] as? String, nil)

        XCTAssertEqual(GlobalState.globalAttributes["attribute-1"] as? Int64, nil)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-2"] as? String, nil)

        GlobalState.globalAttributes.removeAll()
    }

    func testAddingAttributes() {
        let rumMonitorMock = MockRUMMonitor()
        let bridge = DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { nil }
        )
        bridge.initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        bridge.addAttributes(
            attributes: NSDictionary(
                dictionary: [
                    "attribute-1": 123,
                    "attribute-2": "abc",
                    "attribute-3": true,
                ]
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-1"] as? Int64, 123)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-2"] as? String, "abc")
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-3"] as? Bool, true)

        XCTAssertEqual(GlobalState.globalAttributes["attribute-1"] as? Int64, 123)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-2"] as? String, "abc")
        XCTAssertEqual(GlobalState.globalAttributes["attribute-3"] as? Bool, true)

        GlobalState.globalAttributes.removeAll()
    }

    func testRemovingAttributes() {
        let rumMonitorMock = MockRUMMonitor()
        let bridge = DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { nil }
        )
        bridge.initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        bridge.addAttributes(
            attributes: NSDictionary(
                dictionary: [
                    "attribute-1": 123,
                    "attribute-2": "abc",
                    "attribute-3": true,
                ]
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-1"] as? Int64, 123)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-2"] as? String, "abc")
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-3"] as? Bool, true)

        XCTAssertEqual(GlobalState.globalAttributes["attribute-1"] as? Int64, 123)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-2"] as? String, "abc")
        XCTAssertEqual(GlobalState.globalAttributes["attribute-3"] as? Bool, true)

        bridge.removeAttributes(
            keys: ["attribute-1", "attribute-2"], resolve: mockResolve, reject: mockReject)

        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-1"] as? Int64, nil)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-2"] as? String, nil)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-3"] as? Bool, true)

        XCTAssertEqual(GlobalState.globalAttributes["attribute-1"] as? Int64, nil)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-2"] as? String, nil)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-3"] as? Bool, true)

        bridge.removeAttributes(keys: ["attribute-3"], resolve: mockResolve, reject: mockReject)

        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-1"] as? Int64, nil)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-2"] as? String, nil)
        XCTAssertEqual(rumMonitorMock.addedAttributes["attribute-3"] as? Bool, nil)

        XCTAssertEqual(GlobalState.globalAttributes["attribute-1"] as? Int64, nil)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-2"] as? String, nil)
        XCTAssertEqual(GlobalState.globalAttributes["attribute-3"] as? Bool, nil)

        GlobalState.globalAttributes.removeAll()

    }

    func testBuildLongTaskThreshold() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.nativeLongTaskThresholdMs = 2500
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.longTaskThreshold, 2.5)
    }

    func testBuildNoLongTaskTracking() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.nativeLongTaskThresholdMs = 0
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.longTaskThreshold, nil)
    }

    func testFirstPartyHosts() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.resourceTraceSampleRate = 66
        rumConfiguration.firstPartyHosts = ([
            ["match": "example.com", "propagatorTypes": ["datadog", "b3"]],
            ["match": "datadog.com", "propagatorTypes": ["b3multi", "tracecontext"]],
        ] as NSArray).asFirstPartyHosts()

        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)
        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        let expectedFirstPartyHosts: [String: Set<TracingHeaderType>]? = [
            "example.com": [.datadog, .b3], "datadog.com": [.b3multi, .tracecontext],
        ]
        var actualFirstPartyHosts: [String: Set<TracingHeaderType>]?
        var actualTracingSamplingRate: Float?
        var actualTraceContextInjection: TraceContextInjection?
        switch ddConfig.urlSessionTracking?.firstPartyHostsTracing {
        case .trace: break
        case let .traceWithHeaders(hostsWithHeaders, samplingRate, traceContextInjection):
            actualFirstPartyHosts = hostsWithHeaders
            actualTracingSamplingRate = samplingRate
            actualTraceContextInjection = traceContextInjection
        case .none: break
        }

        XCTAssertEqual(actualFirstPartyHosts, expectedFirstPartyHosts)
        XCTAssertEqual(actualTracingSamplingRate, 66)
        XCTAssertEqual(actualTraceContextInjection, .sampled)
    }

    // MARK: - nativeIosResourceTracking (URLSession tracking tri-state)

    private func buildURLSessionTracking(
        nativeIosResourceTracking: Bool?,
        firstPartyHosts: [String: Set<TracingHeaderType>]?,
        disallowList: [String] = []
    ) -> RUM.Configuration.URLSessionTracking? {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.resourceTraceSampleRate = 66
        rumConfiguration.nativeIosResourceTracking = nativeIosResourceTracking
        rumConfiguration.nativeIosResourceTrackingDisallowList = disallowList
        rumConfiguration.firstPartyHosts = firstPartyHosts
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)
        return DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        ).urlSessionTracking
    }

    /// Returns the hosts of `.traceWithHeaders`, or `nil` when tracing is not configured.
    private func tracedHosts(
        _ tracking: RUM.Configuration.URLSessionTracking?
    ) -> [String: Set<TracingHeaderType>]? {
        switch tracking?.firstPartyHostsTracing {
        case let .traceWithHeaders(hostsWithHeaders, samplingRate, _):
            XCTAssertEqual(samplingRate, 66)
            return hostsWithHeaders
        case .trace, .none:
            return nil
        }
    }

    private let nonEmptyFirstPartyHosts: [String: Set<TracingHeaderType>] = [
        "example.com": [.datadog, .tracecontext]
    ]

    // Legacy (nil) behavior: must be unchanged

    func testNativeIosResourceTrackingNilWithEmptyFirstPartyHostsEnablesTracking() {
        // Regression: JS default `firstPartyHosts: []` => URLSession tracking ON
        let tracking = buildURLSessionTracking(nativeIosResourceTracking: nil, firstPartyHosts: [:])
        XCTAssertNotNil(tracking)
        XCTAssertNotNil(tracking?.resourceAttributesProvider)
        XCTAssertEqual(tracedHosts(tracking), [:])
    }

    func testNativeIosResourceTrackingNilWithNilFirstPartyHostsDisablesTracking() {
        let tracking = buildURLSessionTracking(nativeIosResourceTracking: nil, firstPartyHosts: nil)
        XCTAssertNil(tracking)
    }

    func testNativeIosResourceTrackingNilWithFirstPartyHostsTracesHosts() {
        let tracking = buildURLSessionTracking(
            nativeIosResourceTracking: nil, firstPartyHosts: nonEmptyFirstPartyHosts)
        XCTAssertNotNil(tracking)
        XCTAssertNotNil(tracking?.resourceAttributesProvider)
        XCTAssertEqual(tracedHosts(tracking), nonEmptyFirstPartyHosts)
    }

    // Explicit opt-in

    func testNativeIosResourceTrackingTrueWithNilFirstPartyHostsEnablesTrackingWithoutTracing() {
        let tracking = buildURLSessionTracking(nativeIosResourceTracking: true, firstPartyHosts: nil)
        XCTAssertNotNil(tracking)
        XCTAssertNotNil(tracking?.resourceAttributesProvider)
        XCTAssertNil(tracking?.firstPartyHostsTracing)
    }

    func testNativeIosResourceTrackingTrueWithEmptyFirstPartyHostsEnablesTracking() {
        let tracking = buildURLSessionTracking(nativeIosResourceTracking: true, firstPartyHosts: [:])
        XCTAssertNotNil(tracking)
        XCTAssertNotNil(tracking?.resourceAttributesProvider)
        XCTAssertEqual(tracedHosts(tracking), [:])
    }

    func testNativeIosResourceTrackingTrueWithFirstPartyHostsTracesHosts() {
        let tracking = buildURLSessionTracking(
            nativeIosResourceTracking: true, firstPartyHosts: nonEmptyFirstPartyHosts)
        XCTAssertNotNil(tracking)
        XCTAssertNotNil(tracking?.resourceAttributesProvider)
        XCTAssertEqual(tracedHosts(tracking), nonEmptyFirstPartyHosts)
    }

    // Explicit opt-out

    func testNativeIosResourceTrackingFalseWithNilFirstPartyHostsDisablesTracking() {
        XCTAssertNil(buildURLSessionTracking(nativeIosResourceTracking: false, firstPartyHosts: nil))
    }

    func testNativeIosResourceTrackingFalseWithEmptyFirstPartyHostsDisablesTracking() {
        XCTAssertNil(buildURLSessionTracking(nativeIosResourceTracking: false, firstPartyHosts: [:]))
    }

    func testNativeIosResourceTrackingFalseWithFirstPartyHostsDisablesTracking() {
        XCTAssertNil(buildURLSessionTracking(
            nativeIosResourceTracking: false, firstPartyHosts: nonEmptyFirstPartyHosts))
    }

    // MARK: - nativeIosResourceTrackingDisallowList

    private let disallowList = ["https://3p.example.com/*", "https://cdn.example.com/a"]

    /// Runs `block` with `DD.logger` replaced by a recording logger, restoring the original afterwards.
    private func withRecordingLogger(_ block: () -> Void) -> [(level: CoreLoggerLevel, message: String)] {
        let recordingLogger = RecordingCoreLogger()
        let originalLogger = DD.logger
        DD.logger = recordingLogger
        defer { DD.logger = originalLogger }
        block()
        return recordingLogger.recordedLogs
    }

    private func disallowListWarnings(
        _ logs: [(level: CoreLoggerLevel, message: String)]
    ) -> [(level: CoreLoggerLevel, message: String)] {
        return logs.filter { $0.level == .warn && $0.message.contains("nativeIosResourceTrackingDisallowList") }
    }

    func testDisallowListIsPassedWhenTrackingExplicitlyEnabled() {
        let tracking = buildURLSessionTracking(
            nativeIosResourceTracking: true, firstPartyHosts: nil, disallowList: disallowList)
        XCTAssertNotNil(tracking)
        XCTAssertEqual(tracking?.disallowList, disallowList)
    }

    func testDisallowListIsPassedWhenTrackingEnabledByLegacyFirstPartyHosts() {
        let tracking = buildURLSessionTracking(
            nativeIosResourceTracking: nil, firstPartyHosts: nonEmptyFirstPartyHosts, disallowList: disallowList)
        XCTAssertNotNil(tracking)
        XCTAssertEqual(tracking?.disallowList, disallowList)
        XCTAssertEqual(tracedHosts(tracking), nonEmptyFirstPartyHosts)
    }

    func testDisallowListDefaultsToEmptyWhenTrackingEnabled() {
        let tracking = buildURLSessionTracking(nativeIosResourceTracking: true, firstPartyHosts: nil)
        XCTAssertNotNil(tracking)
        XCTAssertEqual(tracking?.disallowList, [])
    }

    func testDisallowListDoesNotEnableTrackingWhenExplicitlyDisabled() {
        var tracking: RUM.Configuration.URLSessionTracking?
        let logs = withRecordingLogger {
            tracking = buildURLSessionTracking(
                nativeIosResourceTracking: false, firstPartyHosts: nil, disallowList: disallowList)
        }
        XCTAssertNil(tracking)
        XCTAssertEqual(disallowListWarnings(logs).count, 1)
    }

    func testDisallowListDoesNotEnableTrackingWhenLegacyDisabled() {
        var tracking: RUM.Configuration.URLSessionTracking?
        let logs = withRecordingLogger {
            tracking = buildURLSessionTracking(
                nativeIosResourceTracking: nil, firstPartyHosts: nil, disallowList: disallowList)
        }
        XCTAssertNil(tracking)
        XCTAssertEqual(disallowListWarnings(logs).count, 1)
    }

    func testNoDisallowListWarningWhenTrackingDisabledAndListEmpty() {
        let logs = withRecordingLogger {
            XCTAssertNil(buildURLSessionTracking(nativeIosResourceTracking: false, firstPartyHosts: nil))
        }
        XCTAssertTrue(disallowListWarnings(logs).isEmpty)
    }

    func testNoDisallowListWarningWhenTrackingEnabled() {
        let logs = withRecordingLogger {
            XCTAssertNotNil(buildURLSessionTracking(
                nativeIosResourceTracking: true, firstPartyHosts: nil, disallowList: disallowList))
        }
        XCTAssertTrue(disallowListWarnings(logs).isEmpty)
    }

    func testBuildTelemetrySampleRate() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.telemetrySampleRate = 42.0
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.telemetrySampleRate, 42.0)
    }

    func testProxyConfiguration() {
        let configuration: DdSdkConfiguration = .mockAny(
            proxyConfiguration: ([
                "type": "http",
                "address": "host",
                "port": 99,
                "username": "username",
                "password": "pwd",
            ] as NSDictionary).asProxyConfiguration()
        )

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration)

        XCTAssertEqual(ddConfig.proxyConfiguration?["HTTPProxy"] as? String, "host")
        XCTAssertEqual(ddConfig.proxyConfiguration?["HTTPPort"] as? NSNumber, 99)
        XCTAssertEqual(ddConfig.proxyConfiguration?[kCFProxyUsernameKey] as? String, "username")
        XCTAssertEqual(ddConfig.proxyConfiguration?[kCFProxyPasswordKey] as? String, "pwd")
    }

    func testBuildConfigurationAverageVitalsUpdateFrequency() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.vitalsUpdateFrequency = RUM.Configuration.VitalsFrequency.average
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.vitalsUpdateFrequency, .average)
    }

    func testBuildConfigurationNilVitalsUpdateFrequency() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.vitalsUpdateFrequency = nil
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.vitalsUpdateFrequency, nil)
    }

    func testBuildConfigurationEnabledTimeseries() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.enableTimeseries = true
        rumConfiguration.timeseriesCollectTypes = ["cpu", "memory"]
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.timeseries?.collectTypes, [.cpu, .memory])
    }

    func testBuildConfigurationDisabledTimeseriesByDefault() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.enableTimeseries = nil
        rumConfiguration.timeseriesCollectTypes = nil
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertNil(ddConfig.timeseries)
    }

    func testBuildConfigurationAverageUploadFrequency() {
        let configuration: DdSdkConfiguration = .mockAny(uploadFrequency: "AVERAGE")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.uploadFrequency, .average)
    }

    func testBuildConfigurationFrequentUploadFrequency() {
        let configuration: DdSdkConfiguration = .mockAny(uploadFrequency: "FREQUENT")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.uploadFrequency, .frequent)
    }

    func testBuildConfigurationRareUploadFrequency() {
        let configuration: DdSdkConfiguration = .mockAny(uploadFrequency: "RARE")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.uploadFrequency, .rare)
    }

    func testBuildConfigurationSmallBatchSize() {
        let configuration: DdSdkConfiguration = .mockAny(batchSize: "SMALL")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.batchSize, .small)
    }

    func testBuildConfigurationMediumBatchSize() {
        let configuration: DdSdkConfiguration = .mockAny(batchSize: "MEDIUM")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.batchSize, .medium)
    }

    func testBuildConfigurationLargeBatchSize() {
        let configuration: DdSdkConfiguration = .mockAny(batchSize: "LARGE")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.batchSize, .large)
    }

    func testBuildConfigurationLowBatchProcessingLevel() {
        let configuration: DdSdkConfiguration = .mockAny(batchProcessingLevel: "LOW")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.batchProcessingLevel, .low)
    }

    func testBuildConfigurationMediumBatchProcessingLevel() {
        let configuration: DdSdkConfiguration = .mockAny(batchProcessingLevel: "MEDIUM")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.batchProcessingLevel, .medium)
    }

    func testBuildConfigurationHighBatchProcessingLevel() {
        let configuration: DdSdkConfiguration = .mockAny(batchProcessingLevel: "HIGH")

        let ddConfig = DdSdkNativeInitialization().buildSDKConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.batchProcessingLevel, .high)
    }

    func testJsRefreshRateInitializationWithLongTaskDisabled() {
        let mockRefreshRateMonitor = MockJSRefreshRateMonitor()
        let rumMonitorMock = MockRUMMonitor()

        let rumConfiguration = NSMutableDictionary(dictionary: DefaultRumConfigurationDict)
        rumConfiguration["longTaskThresholdMs"] = 0.0

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: mockRefreshRateMonitor,
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { rumMonitorMock._internalMock }
        ).initialize(
            configuration: .mockAny(rumConfiguration: rumConfiguration),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertTrue(mockRefreshRateMonitor.isStarted)

        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.20)
        // Check that we have jumped to another thread and returned before actually calling RUM:
        XCTAssertEqual(rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds], nil)

        // Wait for async execution on the sharedQueue to be over:
        sharedQueue.sync {}
        XCTAssertEqual(rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds], 0.20)
        XCTAssertEqual(rumMonitorMock.receivedLongTasks.count, 0)
    }

    func testJsRefreshRateInitializationNeverVitalsUpdateFrequency() {
        let mockRefreshRateMonitor = MockJSRefreshRateMonitor()
        let rumMonitorMock = MockRUMMonitor()

        let rumConfiguration = NSMutableDictionary(dictionary: DefaultRumConfigurationDict)
        rumConfiguration["longTaskThresholdMs"] = 0.0
        rumConfiguration["vitalsUpdateFrequency"] = "never"

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: mockRefreshRateMonitor,
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { rumMonitorMock._internalMock }
        ).initialize(
            configuration: .mockAny(
                rumConfiguration: rumConfiguration
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertFalse(mockRefreshRateMonitor.isStarted)

        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.20)
        // Wait for async execution on the sharedQueue to be over:
        sharedQueue.sync {}
        XCTAssertEqual(rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds], nil)
        XCTAssertEqual(rumMonitorMock.receivedLongTasks.count, 0)
    }

    func testJsLongTaskCollectionWithRefreshRateInitializationNeverVitalsUpdateFrequency() {
        let mockRefreshRateMonitor = MockJSRefreshRateMonitor()
        let rumMonitorMock = MockRUMMonitor()

        let rumConfiguration = NSMutableDictionary(dictionary: DefaultRumConfigurationDict)
        rumConfiguration["longTaskThresholdMs"] = 0.2
        rumConfiguration["vitalsUpdateFrequency"] = "never"

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: mockRefreshRateMonitor,
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { rumMonitorMock._internalMock }
        ).initialize(
            configuration: .mockAny(
                rumConfiguration: rumConfiguration
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertTrue(mockRefreshRateMonitor.isStarted)

        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.25)
        // Check that we have jumped to another thread and returned before actually calling RUM:
        XCTAssertEqual(rumMonitorMock.receivedLongTasks.count, 0)

        // Wait for async execution on the sharedQueue to be over:
        sharedQueue.sync {}
        XCTAssertEqual(rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds], nil)
        XCTAssertEqual(rumMonitorMock.receivedLongTasks.count, 1)
        XCTAssertEqual(rumMonitorMock.receivedLongTasks.first?.value, 0.25)
    }

    func testJsLongTaskCollection() {
        let mockRefreshRateMonitor = MockJSRefreshRateMonitor()
        let rumMonitorMock = MockRUMMonitor()

        let rumConfiguration = NSMutableDictionary(dictionary: DefaultRumConfigurationDict)
        rumConfiguration["longTaskThresholdMs"] = 200
        rumConfiguration["vitalsUpdateFrequency"] = RUM.Configuration.VitalsFrequency.average

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: mockRefreshRateMonitor,
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { rumMonitorMock._internalMock }
        ).initialize(
            configuration: .mockAny(
                rumConfiguration: rumConfiguration
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertTrue(mockRefreshRateMonitor.isStarted)

        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.05)
        // Wait for async execution on the sharedQueue to be over:
        sharedQueue.sync {}
        XCTAssertEqual(rumMonitorMock.receivedLongTasks.count, 0)

        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.25)
        // Wait for async execution on the sharedQueue to be over:
        sharedQueue.sync {}
        XCTAssertEqual(rumMonitorMock.receivedLongTasks.count, 1)
        XCTAssertEqual(rumMonitorMock.receivedLongTasks.first?.value, 0.25)
        XCTAssertEqual(rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds], 0.25)
    }

    func testFrameTimeNormalizationFromCallback() {
        let mockRefreshRateMonitor = MockJSRefreshRateMonitor()
        let rumMonitorMock = MockRUMMonitor()
        let rumConfiguration = NSMutableDictionary(dictionary: DefaultRumConfigurationDict)

        rumConfiguration["longTaskThresholdMs"] = 200
        rumConfiguration["vitalsUpdateFrequency"] = RUM.Configuration.VitalsFrequency.average

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: mockRefreshRateMonitor,
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { rumMonitorMock._internalMock }
        ).initialize(
            configuration: .mockAny(
                rumConfiguration: rumConfiguration
            ),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertTrue(mockRefreshRateMonitor.isStarted)

        // 10 fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.1)
        sharedQueue.sync {}
        XCTAssertEqual(rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds], 0.1)

        // 30 fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.03)
        sharedQueue.sync {}
        XCTAssertEqual(rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds], 0.03)

        // 45 fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.02)
        sharedQueue.sync {}
        XCTAssertEqual(rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds], 0.02)

        // 60 fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.016)
        sharedQueue.sync {}
        XCTAssertEqual(
            rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds]!, 0.016,
            accuracy: 0.001)

        // 90 fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.011)
        sharedQueue.sync {}
        XCTAssertEqual(
            rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds]!, 0.016,
            accuracy: 0.001)

        // 120 fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.008)
        sharedQueue.sync {}
        XCTAssertEqual(
            rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds]!, 0.016,
            accuracy: 0.001)

        // 120 fps, display running at 120Hz -> Normalized to 60fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.0083, displayFps: 120.0)
        sharedQueue.sync {}
        XCTAssertEqual(
            rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds]!, 0.016,
            accuracy: 0.001)

        // 60 fps, display running at 120Hz -> Normalized to 30fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.016, displayFps: 120.0)
        sharedQueue.sync {}
        XCTAssertEqual(
            rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds]!, 0.032,
            accuracy: 0.001)

        // 60 fps, display running at 60Hz -> Normalized to 60fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.016, displayFps: 60.0)
        sharedQueue.sync {}
        XCTAssertEqual(
            rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds]!, 0.016,
            accuracy: 0.001)

        // 30 fps, display running at 60Hz -> Normalized to 30fps
        mockRefreshRateMonitor.executeFrameCallback(frameTime: 0.03, displayFps: 60.0)
        sharedQueue.sync {}
        XCTAssertEqual(
            rumMonitorMock.lastReceivedPerformanceMetrics[.jsFrameTimeSeconds]!, 0.03,
            accuracy: 0.001)
    }

    func testFrameTimeNormalizationUtilityFunction() {

        // 10 fps, 60fps capable device, 60 fps budget -> Normalized to 10fps
        var frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.1, fpsBudget: 60.0, deviceDisplayFps: 60.0)
        XCTAssertEqual(frameTimeSeconds, 0.1, accuracy: 0.01)

        // 30 fps, 60fps capable device, 60 fps budget -> Normalized to 30fps
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.03, fpsBudget: 60.0, deviceDisplayFps: 60.0)
        XCTAssertEqual(frameTimeSeconds, 0.03, accuracy: 0.01)

        // 60 fps, 60fps capable device, 60 fps budget-> Normalized to 60fps
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.016, fpsBudget: 60.0, deviceDisplayFps: 60.0)
        XCTAssertEqual(frameTimeSeconds, 0.016, accuracy: 0.01)

        // 60 fps, 120fps capable device, 60 fps budget -> Normalized to 30fps
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.016, fpsBudget: 60.0, deviceDisplayFps: 120.0)
        XCTAssertEqual(frameTimeSeconds, 0.03, accuracy: 0.01)

        // 120 fps, 120fps capable device, 60 fps budget -> Normalized to 60fps
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.0083, fpsBudget: 60.0, deviceDisplayFps: 120.0)
        XCTAssertEqual(frameTimeSeconds, 0.016, accuracy: 0.001)

        // 90 fps, 120fps capable device, 60 fps budget -> Normalized to 45fps
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.0111, fpsBudget: 60.0, deviceDisplayFps: 120.0)
        XCTAssertEqual(frameTimeSeconds, 0.0222, accuracy: 0.001)

        // 100 fps, 120fps capable device, 60 fps budget -> Normalized to 50fps
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.01, fpsBudget: 60.0, deviceDisplayFps: 120.0)
        XCTAssertEqual(frameTimeSeconds, 0.02, accuracy: 0.001)

        // 120 fps, 120fps capable device, 120 fps budget -> Normalized to 120fps
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.0083, fpsBudget: 120.0, deviceDisplayFps: 120.0)
        XCTAssertEqual(frameTimeSeconds, 0.0083, accuracy: 0.001)

        // 80 fps, 160fps capable device, 60 fps budget -> Normalized to 30fps
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.0125, fpsBudget: 60.0, deviceDisplayFps: 160.0)
        XCTAssertEqual(frameTimeSeconds, 0.033, accuracy: 0.001)

        // 160 fps, 160fps capable device, 60 fps budget -> Normalized to 60fps
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.00625, fpsBudget: 60.0, deviceDisplayFps: 160.0)
        XCTAssertEqual(frameTimeSeconds, 0.016, accuracy: 0.001)

        // Edge cases
        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0, fpsBudget: 0, deviceDisplayFps: 0)
        XCTAssertEqual(frameTimeSeconds, 0.016, accuracy: 0.001)

        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.016, fpsBudget: 0, deviceDisplayFps: 0)
        XCTAssertEqual(frameTimeSeconds, 0.016, accuracy: 0.001)

        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.016, fpsBudget: 60.0, deviceDisplayFps: 0)
        XCTAssertEqual(frameTimeSeconds, 0.016, accuracy: 0.001)

        frameTimeSeconds = DdSdkImplementation.normalizeFrameTimeForDeviceRefreshRate(
            0.016, fpsBudget: 0, deviceDisplayFps: 60.0)
        XCTAssertEqual(frameTimeSeconds, 0.016, accuracy: 0.001)
    }

    func testSDKInitializationWithCustomEndpoints() throws {
        let mockRefreshRateMonitor = MockJSRefreshRateMonitor()
        let rumMonitorMock = MockRUMMonitor()

        let rumConfiguration = NSMutableDictionary(dictionary: DefaultRumConfigurationDict)
        let logsConfiguration = NSMutableDictionary(dictionary: DefaultLogsConfigurationDict)
        let traceConfiguration = NSMutableDictionary(dictionary: DefaultTraceConfigurationDict)

        rumConfiguration["customEndpoint"] = "https://rum.example.com"
        logsConfiguration["customEndpoint"] = "https://logs.example.com"
        traceConfiguration["customEndpoint"] = "https://trace.example.com"

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: mockRefreshRateMonitor,
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { rumMonitorMock._internalMock }
        ).initialize(
            configuration: .mockAny(
                rumConfiguration: rumConfiguration, logsConfiguration: logsConfiguration,
                traceConfiguration: traceConfiguration),
            resolve: mockResolve,
            reject: mockReject
        )

        let logsFeature = try XCTUnwrap(CoreRegistry.default as? DatadogCore).get(
            feature: LogsFeature.self)
        let customLogsEndpoint = try XCTUnwrap(
            logsFeature?.requestBuilder as? DatadogLogs.RequestBuilder
        ).customIntakeURL
        XCTAssertEqual(customLogsEndpoint?.absoluteString, "https://logs.example.com/api/v2/logs")

        let rumFeature = try XCTUnwrap(CoreRegistry.default as? DatadogCore).get(
            feature: RUMFeature.self)
        let customRumEndpoint = try XCTUnwrap(
            rumFeature?.requestBuilder as? DatadogRUM.RequestBuilder
        ).customIntakeURL
        XCTAssertEqual(customRumEndpoint?.absoluteString, "https://rum.example.com/api/v2/rum")

        let traceFeature = try XCTUnwrap(CoreRegistry.default as? DatadogCore).get(
            feature: TraceFeature.self)
        let customTraceEndpoint = try XCTUnwrap(
            traceFeature?.requestBuilder as? TracingRequestBuilder
        ).customIntakeURL
        XCTAssertEqual(
            customTraceEndpoint?.absoluteString, "https://trace.example.com/api/v2/spans")
    }

    func testSDKInitializationWithLoggerConfiguration() {
        let logsConfiguration = NSMutableDictionary(dictionary: DefaultLogsConfigurationDict)
        logsConfiguration["bundleLogsWithRum"] = false
        logsConfiguration["bundleLogsWithTraces"] = false

        let configuration: NSDictionary = .mockAny(
            logsConfiguration: logsConfiguration
        )

        let rumMonitorMock = MockRUMMonitor()
        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: DispatchQueueMock(),
            jsRefreshRateMonitor: MockJSRefreshRateMonitor(),
            RUMMonitorProvider: { rumMonitorMock },
            RUMMonitorInternalProvider: { rumMonitorMock._internalMock }
        ).initialize(
            configuration: configuration,
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertFalse(DatadogSDKWrapper.shared.loggerConfiguration.bundleWithRumEnabled)
        XCTAssertFalse(DatadogSDKWrapper.shared.loggerConfiguration.bundleWithTraceEnabled)
    }

    func testBackgroundTrackingEnabled() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.trackBackgroundEvents = true
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.trackBackgroundEvents, true)
    }

    func testBackgroundTrackingDisabled() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.trackBackgroundEvents = false
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.trackBackgroundEvents, false)
    }

    func testBackgroundTrackingUndefined() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.trackBackgroundEvents = nil
        let configuration: DdSdkConfiguration = DdSdkConfiguration.mockAny(
            rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.trackBackgroundEvents, false)
    }

    func testAnonymousUserTrackingEnabled() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.trackAnonymousUser = true
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.trackAnonymousUser, true)
    }

    func testAnonymousUserTrackingDisabled() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.trackAnonymousUser = false
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        XCTAssertEqual(ddConfig.trackAnonymousUser, false)
    }

    func testAnonymousUserTrackingUndefined() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.trackAnonymousUser = nil
        let configuration: DdSdkConfiguration = DdSdkConfiguration.mockAny(
            rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        // nil keeps the native SDK default
        XCTAssertEqual(ddConfig.trackAnonymousUser, true)
    }

    func testConfigurationTelemetryOverride() throws {
        let core = MockDatadogCore()
        CoreRegistry.register(default: core)
        DatadogSDKWrapper.shared.resolveInstance(named: CoreRegistry.defaultInstanceName)
        defer { CoreRegistry.unregisterDefault() }

        let rumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.longTaskThresholdMs = 0.1
        rumConfiguration.nativeCrashReportEnabled = false
        rumConfiguration.nativeLongTaskThresholdMs = 0.0

        let configuration: DdSdkConfiguration = DdSdkConfiguration.mockAny(
            rumConfiguration: rumConfiguration,
            configurationForTelemetry: [
                "initializationType": "LEGACY", "trackErrors": true, "trackInteractions": true,
                "trackNetworkRequests": true, "reactVersion": "18.2.0",
                "reactNativeVersion": "0.71.0",
            ]
        )

        DdSdkImplementation().overrideReactNativeTelemetry(rnConfiguration: configuration)

        XCTAssertEqual(core.configuration?.initializationType, "LEGACY")
        XCTAssertEqual(core.configuration?.trackErrors, true)
        XCTAssertEqual(core.configuration?.trackUserInteractions, true)
        XCTAssertEqual(core.configuration?.trackNetworkRequests, true)
        XCTAssertEqual(core.configuration?.trackNativeErrors, false)
        XCTAssertEqual(core.configuration?.trackNativeLongTasks, false)
        XCTAssertEqual(core.configuration?.trackLongTask, true)
        XCTAssertEqual(core.configuration?.reactVersion, "18.2.0")
        XCTAssertEqual(core.configuration?.reactNativeVersion, "0.71.0")
    }

    func testDropsResourceMarkedAsDropped() throws {
        let configuration: DdSdkConfiguration = .mockAny()

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        let resourceEventMapper = try XCTUnwrap(ddConfig.resourceEventMapper)

        let mockDroppedResourceEvent = RUMResourceEvent.mockRandomDropped()
        let mappedDroppedEvent = resourceEventMapper(mockDroppedResourceEvent)
        XCTAssertNil(mappedDroppedEvent)

        let mockResourceEvent = RUMResourceEvent.mockRandom()
        let mappedEvent = resourceEventMapper(mockResourceEvent)
        XCTAssertNotNil(mappedEvent)
    }

    func testResourceAttributesProviderMarksTrackedByRequestsAsDropped() throws {
        let rumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.firstPartyHosts = ["example.com": [.datadog]]
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        let resourceAttributesProvider = try XCTUnwrap(
            ddConfig.urlSessionTracking?.resourceAttributesProvider
        )

        // Request with x-datadog-tracked-by header should be marked for dropping
        let trackedRequest = URLRequest.mockWith(headerFields: [InternalConfigurationAttributes.trackedByHeaderKey: InternalConfigurationAttributes.trackedByHeaderValue])
        let trackedAttributes = resourceAttributesProvider(trackedRequest, nil, nil, nil)
        XCTAssertNotNil(trackedAttributes)
        XCTAssertEqual(trackedAttributes?[InternalConfigurationAttributes.dropResource] as? Bool, true)

        // Request without the header should not be marked for dropping
        let untrackedRequest = URLRequest.mockWith(headerFields: [:])
        let untrackedAttributes = resourceAttributesProvider(untrackedRequest, nil, nil, nil)
        XCTAssertNil(untrackedAttributes)
    }

    func testDropsActionMarkedAsDropped() throws {
        let configuration: DdSdkConfiguration = .mockAny()

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        let actionEventMapper = try XCTUnwrap(ddConfig.actionEventMapper)

        let mockDroppedActionEvent = RUMActionEvent.mockRandomDropped()
        let mappedDroppedEvent = actionEventMapper(mockDroppedActionEvent)
        XCTAssertNil(mappedDroppedEvent)

        let mockActionEvent = RUMActionEvent.mockRandom()
        let mappedEvent = actionEventMapper(mockActionEvent)
        XCTAssertNotNil(mappedEvent)
    }

    func testReactNativeThreadMonitorsRunOnBridge() throws {
        let bridge = DispatchQueueMock()
        let mockJSRefreshRateMonitor = MockJSRefreshRateMonitor()
        let rumConfiguration = NSMutableDictionary(dictionary: DefaultRumConfigurationDict)
        rumConfiguration["longTaskThresholdMs"] = 0.2

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: bridge,
            jsRefreshRateMonitor: mockJSRefreshRateMonitor,
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: .mockAny(rumConfiguration: rumConfiguration),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertTrue(bridge.isSameQueue(queue: mockJSRefreshRateMonitor.jsQueue!))
    }

    func testCallsOnSdkInitializedListeners() throws {
        let bridge = DispatchQueueMock()
        let mockJSRefreshRateMonitor = MockJSRefreshRateMonitor()
        let mockListener = MockOnSdkInitializedListener()

        DatadogSDKWrapper.shared.addOnSdkInitializedListener(listener: mockListener.listener)

        DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: bridge,
            jsRefreshRateMonitor: mockJSRefreshRateMonitor,
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        ).initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        XCTAssertTrue(mockListener.called)
    }

    func testInitialResourceThreshold() {
        let rumConfiguration: RumConfiguration = makeDefaultRumConfiguration()
        rumConfiguration.initialResourceThreshold = 0.5
        let configuration: DdSdkConfiguration = .mockAny(rumConfiguration: rumConfiguration)

        let ddConfig = DdSdkNativeInitialization().buildRumConfiguration(
            configuration: configuration
        )

        let predicate = ddConfig.networkSettledResourcePredicate
        let earlyResource = TNSResourceParams(
            url: "https://datadoghq.com",
            timeSinceViewStart: 0.1,
            viewName: "Home"
        )

        let onThresholdLimitResource = TNSResourceParams(
            url: "https://datadoghq.com",
            timeSinceViewStart: 0.5,
            viewName: "Home"
        )

        let lateResource = TNSResourceParams(
            url: "https://datadoghq.com",
            timeSinceViewStart: 0.6,
            viewName: "Home"
        )

        XCTAssertTrue(predicate is TimeBasedTNSResourcePredicate)
        XCTAssertTrue(predicate.isInitialResource(from: earlyResource))
        XCTAssertTrue(predicate.isInitialResource(from: onThresholdLimitResource))
        XCTAssertFalse(predicate.isInitialResource(from: lateResource))
    }

    func testClearAllData() throws {
        // Given
        let bridge = DispatchQueueMock()
        let mockJSRefreshRateMonitor = MockJSRefreshRateMonitor()

        let sdk = DdSdkImplementation(
            mainDispatchQueue: DispatchQueueMock(),
            jsDispatchQueue: bridge,
            jsRefreshRateMonitor: mockJSRefreshRateMonitor,
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        )
        sdk.initialize(
            configuration: .mockAny(),
            resolve: mockResolve,
            reject: mockReject
        )

        let core = try XCTUnwrap(CoreRegistry.default as? DatadogCore)
        // On SDK init, underlying `ConsentAwareDataWriter` performs data migration for each feature, which includes
        // data removal in `unauthorised` (`.pending`) directory. To not cause test flakiness, we must ensure that
        // mock data is written only after this operation completes - otherwise, migration may delete mocked files.
        core.readWriteQueue.sync {}

        let featureDirectories: [FeatureDirectories] = try [
            core.directory.getFeatureDirectories(forFeatureNamed: "logging"),
            core.directory.getFeatureDirectories(forFeatureNamed: "tracing"),
        ]

        let allDirectories: [Directory] = featureDirectories.flatMap {
            [$0.authorized, $0.unauthorized]
        }
        try allDirectories.forEach { directory in _ = try directory.createFile(named: .mockRandom())
        }

        let numberOfFiles = try allDirectories.reduce(0) { acc, nextDirectory in
            try acc + nextDirectory.files().count
        }
        XCTAssertEqual(
            numberOfFiles, 4, "Each feature stores 2 files - one authorised and one unauthorised")

        // When
        sdk.clearAllData(resolve: mockResolve, reject: mockReject)

        // Wait for async clear completion in all features:
        core.readWriteQueue.sync {}

        // Then
        let newNumberOfFiles = try allDirectories.reduce(0) { acc, nextDirectory in
            try acc + nextDirectory.files().count
        }
        XCTAssertEqual(newNumberOfFiles, 0, "All files must be removed")
    }
}

private final class MockJSRefreshRateMonitor: RefreshRateMonitor {
    private var refreshRateListener: RefreshRateListener?
    private var frameTimeCallback: frame_time_callback?
    var isStarted: Bool = false
    private(set) var jsQueue: DispatchQueueType?

    init() {}

    public func startMonitoring(
        jsQueue: DispatchQueueType, frameTimeCallback: @escaping frame_time_callback
    ) {
        self.frameTimeCallback = frameTimeCallback
        self.jsQueue = jsQueue
        isStarted = true
    }

    func executeFrameCallback(frameTime: TimeInterval, displayFps: Double = 60.0) {
        frameTimeCallback?(frameTime, displayFps)
    }
}

func makeDefaultRumConfiguration() -> RumConfiguration {
    RumConfiguration(
        applicationId: "app-id",
        trackFrustrations: nil,
        longTaskThresholdMs: 0.0,
        sessionSampleRate: 75.0,
        resourceTraceSampleRate: 80.0,
        vitalsUpdateFrequency: nil,
        trackBackgroundEvents: nil,
        nativeCrashReportEnabled: nil,
        nativeLongTaskThresholdMs: nil,
        nativeViewTracking: nil,
        nativeInteractionTracking: nil,
        firstPartyHosts: nil,
        appHangThreshold: nil,
        trackWatchdogTerminations: false,
        initialResourceThreshold: nil,
        trackMemoryWarnings: true,
        telemetrySampleRate: 45.0,
        customEndpoint: nil,
        enableTimeseries: nil,
        timeseriesCollectTypes: nil
    )
}

func makeDefaultLogsConfiguration() -> LogsConfiguration {
    LogsConfiguration(
        bundleLogsWithRum: true,
        bundleLogsWithTraces: true,
        customEndpoint: nil
    )
}

func makeDefaultTraceConfiguration() -> TraceConfiguration {
    TraceConfiguration(
        customEndpoint: nil
    )
}

extension DdSdkConfiguration {
    static func mockAny(
        additionalConfiguration: NSDictionary? = nil,
        clientToken: NSString = "client-token",
        env: NSString = "env",
        site: NSString? = nil,
        service: NSString? = nil,
        verbosity: NSString? = nil,
        trackingConsent: NSString? = "pending",
        uploadFrequency: NSString? = "AVERAGE",
        batchSize: NSString? = "MEDIUM",
        batchProcessingLevel: NSString? = "MEDIUM",
        proxyConfiguration: [AnyHashable: Any]? = nil,
        rumConfiguration: RumConfiguration? = makeDefaultRumConfiguration(),
        logsConfiguration: LogsConfiguration? = makeDefaultLogsConfiguration(),
        traceConfiguration: TraceConfiguration? = makeDefaultTraceConfiguration(),
        configurationForTelemetry: NSDictionary? = nil,
        instanceName: String? = nil
    ) -> DdSdkConfiguration {
        return DdSdkConfiguration(
            additionalConfiguration: additionalConfiguration,
            clientToken: clientToken as String,
            env: env as String,
            site: site.asSite(),
            service: service,
            verbosity: verbosity,
            trackingConsent: trackingConsent.asTrackingConsent(),
            uploadFrequency: uploadFrequency.asUploadFrequency(),
            batchSize: batchSize.asBatchSize(),
            batchProcessingLevel: batchProcessingLevel.asBatchProcessingLevel(),
            proxyConfiguration: proxyConfiguration,
            rumConfiguration: rumConfiguration,
            logsConfiguration: logsConfiguration,
            traceConfiguration: traceConfiguration,
            configurationForTelemetry: configurationForTelemetry?.asConfigurationForTelemetry(),
            instanceName: instanceName
        )
    }
}

let DefaultRumConfigurationDict: NSDictionary = [
    "applicationId": "app-id",
    "longTaskThresHoldMs": 0.0,
    "sessionSampleRate": 75.0,
    "resourceTraceSampleRate": 80.0,
    "trackWatchdogTerminations": false,
    "trackMemoryWarnings": true,
    "telemetrySampleRate": 45.0,
]

let DefaultLogsConfigurationDict: NSDictionary = [
    "bundleLogsWithRum": true,
    "bundleLogsWithTraces": true,
]

let DefaultTraceConfigurationDict: NSDictionary = [:]

extension NSDictionary {
    static func mockAny(
        additionalConfiguration: NSDictionary? = nil,
        clientToken: NSString = "client-token",
        env: NSString = "env",
        site: NSString? = nil,
        service: NSString? = nil,
        verbosity: NSString? = nil,
        trackingConsent: NSString? = "pending",
        uploadFrequency: NSString? = "AVERAGE",
        batchSize: NSString? = "MEDIUM",
        batchProcessingLevel: NSString? = "MEDIUM",
        proxyConfiguration: [AnyHashable: Any]? = nil,
        firstPartyHosts: [String: Set<TracingHeaderType>]? = nil,
        rumConfiguration: NSDictionary? = DefaultRumConfigurationDict,
        logsConfiguration: NSDictionary? = DefaultLogsConfigurationDict,
        traceConfiguration: NSDictionary? = DefaultTraceConfigurationDict,
        configurationForTelemetry: NSDictionary? = nil,
        instanceName: NSString? = nil
    ) -> NSDictionary {
        let config = NSMutableDictionary()
        let rumConfig = NSMutableDictionary()
        let logsConfig = NSMutableDictionary()
        let traceConfig = NSMutableDictionary()

        config["additionalConfiguration"] = additionalConfiguration
        config["clientToken"] = clientToken
        config["env"] = env
        config["site"] = site
        config["service"] = service
        config["verbosity"] = verbosity
        config["uploadFrequency"] = uploadFrequency
        config["batchSize"] = batchSize
        config["batchProcessingLevel"] = batchProcessingLevel
        config["proxyConfiguration"] = proxyConfiguration
        config["trackingConsent"] = trackingConsent
        config["firstPartyHosts"] = firstPartyHosts
        config["rumConfiguration"] = rumConfig
        config["logsConfiguration"] = logsConfig
        config["traceConfiguration"] = traceConfig
        config["configurationForTelemetry"] = configurationForTelemetry
        config["instanceName"] = instanceName

        rumConfig["applicationId"] = rumConfiguration?["applicationId"]
        rumConfig["sesionSampleRate"] = rumConfiguration?["sessionSampleRate"]
        rumConfig["resourceTraceSampleRate"] = rumConfiguration?["resourceTraceSampleRate"]
        rumConfig["longTaskThresholdMs"] = rumConfiguration?["longTaskThresholdMs"]
        rumConfig["telemetrySampleRate"] = rumConfiguration?["telemetrySampleRate"]
        rumConfig["vitalsUpdateFrequency"] = rumConfiguration?["vitalsUpdateFrequency"]
        rumConfig["trackBackgroundEvents"] = rumConfiguration?["trackBackgroundEvents"]
        rumConfig["trackAnonymousUser"] = rumConfiguration?["trackAnonymousUser"]
        rumConfig["nativeCrashReportEnabled"] = rumConfiguration?["nativeCrashReportEnabled"]
        rumConfig["nativeLongTaskThresholdMs"] = rumConfiguration?["nativeLongTaskThresholdMs"]
        rumConfig["nativeViewTracking"] = rumConfiguration?["nativeViewTracking"]
        rumConfig["nativeInteractionTracking"] = rumConfiguration?["nativeInteractionTracking"]
        rumConfig["customEndpoint"] = rumConfiguration?["customEndpoint"]
        rumConfig["trackFrustrations"] = rumConfiguration?["trackFrustrations"]
        rumConfig["unstable_timeseries"] = rumConfiguration?["unstable_timeseries"]

        logsConfig["bundleLogsWithRum"] = logsConfiguration?["bundleLogsWithRum"]
        logsConfig["bundleLogsWithTraces"] = logsConfiguration?["bundleLogsWithTraces"]
        logsConfig["customEndpoint"] = logsConfiguration?["customEndpoint"]

        traceConfig["customEndpoint"] = traceConfiguration?["customEndpoint"]

        return config
    }
}

extension DdSdkImplementation {
    override convenience init() {
        self.init(
            mainDispatchQueue: DispatchQueue.main,
            jsDispatchQueue: DispatchQueue.main,
            jsRefreshRateMonitor: JSRefreshRateMonitor(),
            RUMMonitorProvider: { MockRUMMonitor() },
            RUMMonitorInternalProvider: { nil }
        )
    }
}

class MockOnSdkInitializedListener {
    var called = false
    var receivedCore: DatadogCoreProtocol?

    lazy var listener: OnSdkInitializedListener = { core in
        self.called = true
        self.receivedCore = core
    }
}

private final class RecordingCoreLogger: CoreLogger {
    private(set) var recordedLogs: [(level: CoreLoggerLevel, message: String)] = []

    func log(_ level: CoreLoggerLevel, message: @autoclosure () -> String, error: Error?) {
        recordedLogs.append((level: level, message: message()))
    }
}
