# Configuration

How a RUM configuration option travels from the customer's code to the native SDKs, and what to change when you add or modify one. Core, Logs and Trace options follow the same pattern with their own types (`CoreConfiguration`, `LogsConfiguration`, `TraceConfiguration`) and their own native parsers and builders.

Paths without a directory are in `packages/core/src/config/`. Paths that start with `ios/`, `android/` or `src/` are relative to `packages/core`. Other paths are relative to the repository root.

## Two kinds of options

- **JS-only**: read only by JavaScript instrumentation, for example `trackFetchResources`, `actionNameAttribute`, or `headerCaptureRules`. Native code never sees them.
- **Native-forwarded**: serialized across the bridge and applied by the native SDKs, for example `nativeViewTracking` (both platforms), `nativeIosResourceTracking` and `appHangThreshold` (iOS only), or `trackNonFatalAnrs` (Android only). Each option's JSDoc states which platforms it applies to.

Some options exist at both levels under different names. `longTaskThresholdMs` sets the threshold for JavaScript long tasks, and `nativeLongTaskThresholdMs` sets the native SDKs' own long task threshold, which they call `longTaskThreshold`. When an option has a JS-level counterpart, the native one takes the `native` prefix.

First, decide which kind your option is: a JS-only option touches about 10 files, and a native-forwarded one touches 20 or more.

## Initialization paths

A customer can initialize the SDK in five ways. An option must be accepted in every path that can carry it.

| Path | Entry point | Where the option must be added |
|---|---|---|
| Sync | `DdSdkReactNative.initialize`, `<DatadogProvider configuration={CoreConfiguration}>` | `features/RumConfiguration.type.ts`, `RumConfiguration` class in `features/RumConfiguration.ts` |
| Async | `<DatadogProvider configuration={AutoInstrumentationConfiguration}>` at mount, then `DatadogProvider.initialize(PartialInitializationConfiguration)` | `AutoInstrumentationConfiguration`, `AutoInstrumentationParameters` and the mapper `addDefaultValuesToAutoInstrumentationConfiguration` (`async/AutoInstrumentationConfiguration.ts`); `PartialInitializationConfiguration` (`async/PartialInitializationConfiguration.ts`) |
| CodePush | `DatadogCodepushProvider` in `packages/codepush` | `buildPartialConfiguration` in `packages/codepush/src/index.ts`, which copies options one by one |
| File-based | `FileBasedConfiguration` reading `datadog-configuration.json` | `FileBasedConfiguration.type.ts`, `FileBasedConfiguration.ts`, `packages/core/datadog-configuration.schema.json` |
| Native-first | `DdSdk.initFromNative` (iOS) or `DdSdkNativeInitialization.initFromNative` (Android) in the app's native code, reading the same JSON file | iOS `asDdSdkConfigurationFromJSON()` in `RNDdSdkConfiguration.swift`; Android `JSONRumConfiguration` in `DdSdkConfiguration.kt` and `JSONDdSdkConfiguration.asDdSdkConfiguration()` in `DdSdkConfigurationExt.kt` |

Async initialization has two steps:

- **At mount**, `addDefaultValuesToAutoInstrumentationConfiguration` copies the mount options field by field and starts JavaScript instrumentation with them. An option missing from this mapper is dropped at mount.
- **At `initialize`**, `buildConfigurationFromPartialConfiguration` (`async/asyncInitializationHelper.tsx`) merges both objects for the native SDK. JavaScript instrumentation is already running, and only `resourceTraceSampleRate` is applied to it again.

So options that JavaScript instrumentation needs belong in `AutoInstrumentationConfiguration`, and options for the native SDK belong in `PartialInitializationConfiguration`. A native-forwarded option that customers may set at mount goes in both.

Native-first init runs before any JavaScript and can run without a React context. The native SDK reads its options from `datadog-configuration.json` only. The app still calls `initialize` from JavaScript (with placeholder credentials) to connect the JS layer: the native SDK skips re-initialization, so native-forwarded options passed from JavaScript are ignored, while JS-only options from that call apply.

## Data flow of a native-forwarded option

1. The customer sets the option in `RumConfiguration`.
2. `DdSdkReactNative.buildConfiguration` builds `DdSdkNativeConfiguration`. It passes `rumConfiguration` as `RumNativeConfiguration`, so the field must exist in `features/RumConfigurationNative.ts`.
3. The bridge delivers a dictionary:
   - iOS: `asDdSdkConfiguration()` in `RNDdSdkConfiguration.swift` reads `rumDict["<key>"]` into `DdSdkConfiguration` (`DdSdkConfiguration.swift`).
   - Android: `ReadableMap.asDdSdkConfiguration()` in `DdSdkConfigurationExt.kt` reads it into `DdSdkConfiguration` (`DdSdkConfiguration.kt`).
4. `DdSdkNativeInitialization` (`DdSdkNativeInitialization.swift`, `DdSdkNativeInitialization.kt`) maps `DdSdkConfiguration` to the native SDK configuration in `buildRumConfiguration`.

The key name and its nesting (top level or `rumConfiguration`) must be the same in the JS payload, in both bridge parsers, and in both JSON file parsers.

## Adding an option

The following checklists can fall out of date. To confirm them, grep for an existing option of the same kind, for example `nativeViewTracking` (native-forwarded) or `actionNameAttribute` (JS-only).

### JS-only

- [ ] `features/RumConfiguration.type.ts`: type and JSDoc
- [ ] `RumConfiguration` class and `DEFAULTS`, exported as `RUM_DEFAULTS` (`features/RumConfiguration.ts`)
- [ ] `AutoInstrumentationConfiguration`, `AutoInstrumentationParameters` and the mapper `addDefaultValuesToAutoInstrumentationConfiguration` (`async/AutoInstrumentationConfiguration.ts`); `buildPartialConfiguration` in `packages/codepush/src/index.ts`
- [ ] The consumer reads the option with its default, for example `DdSdkReactNative.enableFeatures` passing it to `DdRumResourceTracking`
- [ ] File-based: `FileBasedConfiguration.type.ts`, the mapping in `FileBasedConfiguration.ts`, `packages/core/datadog-configuration.schema.json`
- [ ] New public types: export from `types/index.ts` or the feature module, and from `src/index.tsx`
- [ ] Fixtures: `__tests__/__fixtures__/configuration-all-fields.json`
- [ ] Add tests next to each layer you change

### Native-forwarded

Everything in the JS-only list, plus:

- [ ] `RumNativeConfiguration` (`features/RumConfigurationNative.ts`)
- [ ] `PartialInitializationConfiguration`
- [ ] iOS (skip for Android-only options):
  - `RNDdSdkConfiguration.swift`: the bridge parser `asDdSdkConfiguration()`, the JSON parser `asDdSdkConfigurationFromJSON()`, and `DefaultConfiguration` when the option has a default
  - `DdSdkConfiguration.swift`: the field
  - `DdSdkNativeInitialization.swift`: apply it in `buildRumConfiguration`
- [ ] Android (skip for iOS-only options):
  - `DdSdkConfigurationExt.kt`: `ReadableMap.asDdSdkConfiguration()`, `JSONDdSdkConfiguration.asDdSdkConfiguration()`, and `DefaultConfiguration` when the option has a default
  - `DdSdkConfiguration.kt`: the field, in `RumConfiguration` and `JSONRumConfiguration`
  - `DdSdkNativeInitialization.kt`: apply it in `buildRumConfiguration`
- [ ] Fixtures: `ios/Tests/Fixtures/complete-configuration.json`; `android/src/test/resources/input/complete-configuration.json` and `android/src/test/kotlin/com/datadog/tools/unit/DdSdkConfigurationExt.kt`

## Rules

- **Native parsers treat every key as optional.** Read with `getXOrNull` (Kotlin) or `as? T` (Swift). Not every path sends every key: older JS, the JSON file, and the async path omit fields. Fall back to `DefaultConfiguration` for options with a default.
- **`undefined` can be a meaningful value.** Some options must keep the native SDK's own behavior when unset, for example `nativeIosResourceTracking` and `trackNonFatalAnrs`. Don't add a default for them in JS or in `DefaultConfiguration`. Pass `undefined` or `nil` through, and call the native setter only when a value is present.
- **Boolean defaults use `??`.** `option || DEFAULT` turns an explicit `false` into `true` when the default is `true`.
- **Defaults agree across layers.** `RUM_DEFAULTS`, the defaults in `buildPartialConfiguration`, and both `DefaultConfiguration` objects hold the same value.
- **Moving or renaming a key is a breaking change** for the JSON file and native-first init. Update both bridge parsers, both JSON parsers, and the repository's `MIGRATION.md`.
- **Names follow the native SDKs.** Use the native option name and casing. Platform-specific options state "iOS only" or "Android only" in their JSDoc.
- **One option, one shape.** An option has the same name and structure in JS and in `datadog-configuration.json`. A feature is enabled by the presence of its option, not by a separate flag.
