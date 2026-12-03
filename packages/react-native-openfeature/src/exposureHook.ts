/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

import { hasGrantedTrackingConsent } from '@datadog/mobile-react-native/internal/flags';
import type { EvaluationContext, Hook } from '@openfeature/web-sdk';

import { capturedAssignment } from './assignment';
import { withoutAssignmentToken } from './mappers';
import type { DatadogTrackingHooks } from './tracking';

export interface ExposureEvaluation {
    flagKey: string;
    allocationKey?: string;
    variant?: string;
    targetingKey?: string;
    context: EvaluationContext;
    isExposure: boolean;
    isCacheHit: boolean;
    shouldSend: boolean;
    features: Readonly<Record<string, boolean | number | string>>;
}

export function createDatadogExposureHook(
    callback: (evaluation: ExposureEvaluation) => void
): DatadogTrackingHooks {
    const cache = new Map<string, string>();
    let warned = false;
    let active = true;
    const hook: Hook = {
        finally: (context, details) => {
            if (!active || !hasGrantedTrackingConsent?.()) {
                return;
            }
            const assignment =
                details.errorCode || details.reason === 'ERROR'
                    ? undefined
                    : capturedAssignment(details.flagMetadata)?.assignment;
            const isExposure =
                assignment?.doLog === true &&
                !!assignment.allocationKey.trim() &&
                !!assignment.variationKey.trim();
            const { targetingKey } = context.context;
            let isCacheHit = false;
            if (assignment && isExposure) {
                const key = JSON.stringify([
                    context.clientMetadata.domain,
                    context.flagKey,
                    targetingKey
                ]);
                const value = JSON.stringify([
                    assignment.allocationKey,
                    assignment.variationKey,
                    assignment.serialId
                ]);
                isCacheHit = cache.get(key) === value;
                cache.delete(key);
                cache.set(key, value);
                if (cache.size > 1000) {
                    cache.delete(cache.keys().next().value as string);
                }
            }

            const features = Object.fromEntries(
                (assignment?.features ?? [])
                    .filter(feature => feature.destinations.includes('HOOK'))
                    .map(({ key, value }) => [key, value])
            );
            try {
                callback({
                    flagKey: context.flagKey,
                    allocationKey: assignment?.allocationKey,
                    variant: details.variant,
                    targetingKey,
                    context: withoutAssignmentToken(context.context),
                    isExposure,
                    isCacheHit,
                    shouldSend: isExposure && !isCacheHit,
                    features: Object.freeze(features)
                });
            } catch {
                const level = warned ? 'debug' : 'warn';
                warned = true;
                context.logger[level](
                    'Datadog exposure callback threw an exception.'
                );
            }
        }
    };
    return {
        hooks: [hook],
        initialize: async () => {
            active = true;
        },
        shutdown: async () => {
            active = false;
            cache.clear();
        }
    };
}
