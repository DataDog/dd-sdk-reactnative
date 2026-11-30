/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

#include "VegaSampleCrash.h"

#include <cstdlib>

using namespace com::amazon::kepler::turbomodule;

namespace VegaSampleCrashTurboModule {

VegaSampleCrash::VegaSampleCrash() {}
VegaSampleCrash::~VegaSampleCrash() noexcept {}

Promise VegaSampleCrash::crashForTesting() {
  auto* invalidAddress = reinterpret_cast<volatile unsigned char*>(1);
  *invalidAddress = 0;
  std::abort();
}

} // namespace VegaSampleCrashTurboModule
