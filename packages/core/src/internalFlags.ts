/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

// The standalone rules provider can run in a JavaScript runtime without React Native.
export { assignmentExtras, assignmentsByDetails } from './flags/assignment';
export type { TrackingAssignment } from './flags/assignment';
export { hasGrantedTrackingConsent } from './sdk/trackingConsent';
