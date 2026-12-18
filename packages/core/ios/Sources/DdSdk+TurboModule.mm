/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

// The TurboModule half of DdSdk, the only part that needs C++. The rest of the module is in
// DdSdk.m, which is Objective-C so that it can import the Swift sources under Swift Package
// Manager.

#import "DdSdk.h"

#ifdef RCT_NEW_ARCH_ENABLED
#import <DdSdkReactNative/DdSdkReactNative.h>

@interface DdSdk (TurboModule) <NativeDdSdkSpec>
@end

@implementation DdSdk (TurboModule)

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
    return std::make_shared<facebook::react::NativeDdSdkSpecJSI>(params);
}

- (facebook::react::ModuleConstants<JS::NativeDdSdk::Constants::Builder>)constantsToExport
{
    return [self getConstants];
}

- (facebook::react::ModuleConstants<JS::NativeDdSdk::Constants::Builder>)getConstants
{
    // The stored remote configuration is not read on iOS yet, so `remoteConfiguration` is left unset.
    // The cast is required: the codegen protocol returns `ModuleConstants<Constants::Builder>`.
    return (facebook::react::ModuleConstants<JS::NativeDdSdk::Constants::Builder>)
        facebook::react::typedConstants<JS::NativeDdSdk::Constants>({ .remoteConfiguration = nil });
}

@end
#endif
