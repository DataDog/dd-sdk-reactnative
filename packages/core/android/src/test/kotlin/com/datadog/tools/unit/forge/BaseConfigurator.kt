/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

package com.datadog.tools.unit.forge

import com.datadog.android.internal.tests.elmyr.GsonJsonArrayForgeryFactory
import com.datadog.android.internal.tests.elmyr.GsonJsonObjectForgeryFactory
import com.datadog.android.internal.tests.elmyr.GsonJsonPrimitiveForgeryFactory
import com.datadog.android.internal.tests.elmyr.OrgJSONArrayForgeryFactory
import com.datadog.android.internal.tests.elmyr.OrgJSONObjectForgeryFactory
import com.datadog.android.internal.tests.elmyr.ThrowableForgeryFactory
import com.datadog.android.rum.utils.forge.ActionEventForgeryFactory
import com.datadog.android.rum.utils.forge.ResourceEventForgeryFactory
import com.datadog.android.rum.utils.forge.ResourceTimingForgeryFactory
import fr.xgouchet.elmyr.Forge
import fr.xgouchet.elmyr.ForgeConfigurator
import fr.xgouchet.elmyr.jvm.useJvmFactories

/**
 * Base implementation of a [ForgeConfigurator], adding the JVM Forgery Factories (Date, …) and
 * a [ThrowableForgeryFactory].
 */
open class BaseConfigurator :
    ForgeConfigurator {
    /** @inheritDoc */
    override fun configure(forge: Forge) {
        forge.addFactory(ThrowableForgeryFactory())
        forge.addFactory(DdSdkConfigurationForgeryFactory())
        forge.addFactory(PackageInfoForgeryFactory())
        forge.addFactory(TelemetryConfigurationEventForgeryFactory())
        forge.addFactory(ResourceEventForgeryFactory())
        forge.addFactory(ResourceTimingForgeryFactory())
        forge.addFactory(ActionEventForgeryFactory())
        forge.addFactory(GsonJsonArrayForgeryFactory())
        forge.addFactory(GsonJsonObjectForgeryFactory())
        forge.addFactory(GsonJsonPrimitiveForgeryFactory())
        forge.addFactory(OrgJSONArrayForgeryFactory())
        forge.addFactory(OrgJSONObjectForgeryFactory())
        forge.useJvmFactories()
    }
}
