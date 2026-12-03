# Configuration

How a configuration option travels from the customer's code to the native SDKs, and what to change when you add or modify one. Paths are relative to `packages/core` unless they start with `packages/`.

## Two kinds of options

- **JS-only**: read only by JavaScript instrumentation, for example `trackFetchResources`, `actionNameAttribute` or `headerCaptureRules`. Native code never sees them.
- **Native-forwarded**: serialized across the bridge and applied by `dd-sdk-ios` and `dd-sdk-android`, for example `trackMemoryWarnings`, `unstable_timeseries` or `nativeIosResourceTracking`. A native-forwarded option exists on both platforms unless it is explicitly platform-specific (`nativeIos*`).

Decide which kind your option is first: a JS-only option touches about 10 files, a native-forwarded one 20 or more.

## Initialization paths

A customer can initialize the SDK in five ways. An option must work in every path.

| Path | Entry point | Where the option must be added |
|---|---|---|
| Sync | `DdSdkReactNative.initialize`, `<DatadogProvider configuration={CoreConfiguration}>` | `RumConfiguration.type.ts`, `RumConfiguration` class in `features/RumConfiguration.ts` |
| Async | `<DatadogProvider configuration={AutoInstrumentationConfiguration}>` at mount, then `DatadogProvider.initialize(PartialInitializationConfiguration)` | `AutoInstrumentationConfiguration` and `AutoInstrumentationParameters` (`async/AutoInstrumentationConfiguration.ts`), `PartialInitializationConfiguration` (`async/PartialInitializationConfiguration.ts`) |
| CodePush | `DatadogCodepushProvider` in `packages/codepush` | `buildPartialConfiguration` in `packages/codepush/src/index.ts`, which copies options one by one |
| File-based | `FileBasedConfiguration` reading `datadog-configuration.json` | `FileBasedConfiguration.type.ts`, `FileBasedConfiguration.ts`, `datadog-configuration.schema.json` |
| Native-first | `initializeFromNative()` in the app's native code, reading the same JSON file | iOS `asDdSdkConfigurationFromJSON()` in `RNDdSdkConfiguration.swift`; Android `JSONRumConfiguration` in `DdSdkConfiguration.kt` and `JSONDdSdkConfiguration.asDdSdkConfiguration()` in `DdSdkConfigurationExt.kt` |

In the async path, `buildConfigurationFromPartialConfiguration` (`async/asyncInitializationHelper.tsx`) merges both objects; values passed to `initialize` override values passed at mount. Options that instrumentation needs at mount (tracking flags, mappers, `firstPartyHosts`, native tracking flags) belong in `AutoInstrumentationConfiguration`. Options that customers may only know at `initialize` time belong in `PartialInitializationConfiguration`. A native-forwarded option usually goes in both.

Native-first init runs before any JavaScript and can run without a React context.

## Data flow of a native-forwarded option

1. The customer sets the option in `RumConfiguration` (or `CoreConfiguration`, `LogsConfiguration`, `TraceConfiguration`).
2. `DdSdkReactNative.buildConfiguration` builds `DdSdkNativeConfiguration`. It passes `rumConfiguration` as `RumNativeConfiguration`, so the field must exist in `features/RumConfigurationNative.ts`.
3. The bridge delivers a dictionary:
   - iOS: `asDdSdkConfiguration()` in `RNDdSdkConfiguration.swift` reads `rumDict["<key>"]` into `DdSdkConfiguration` (`DdSdkConfiguration.swift`).
   - Android: `ReadableMap.asDdSdkConfiguration()` in `DdSdkConfigurationExt.kt` reads it into `DdSdkConfiguration` (`DdSdkConfiguration.kt`).
4. `DdSdkNativeInitialization` (`DdSdkNativeInitialization.swift`, `DdSdkNativeInitialization.kt`) maps `DdSdkConfiguration` to the native SDK configuration in `buildRumConfiguration`.

The key name and its nesting (top level or `rumConfiguration`) must be the same in the JS payload, in both bridge parsers and in both JSON file parsers.

## Adding an option

To confirm the list, grep for an existing option of the same kind, for example `nativeIosResourceTracking` or `headerCaptureRules`.

### JS-only

- [ ] `RumConfiguration.type.ts`: type and JSDoc
- [ ] `RumConfiguration` class and `DEFAULTS`, exported as `RUM_DEFAULTS` (`features/RumConfiguration.ts`)
- [ ] `AutoInstrumentationConfiguration` and `AutoInstrumentationParameters`; `buildPartialConfiguration` in `packages/codepush/src/index.ts`
- [ ] The consumer reads the option with its default, for example `DdSdkReactNative.enableFeatures` passing it to `DdRumResourceTracking`
- [ ] File-based: `FileBasedConfiguration.type.ts`, the mapping in `FileBasedConfiguration.ts`, `datadog-configuration.schema.json`
- [ ] New public types: export from `config/types/index.ts` or the feature module, and from `src/index.tsx`
- [ ] Fixtures: `config/__tests__/__fixtures__/configuration-all-fields.json`
- [ ] Add tests next to each layer you change

### Native-forwarded

Everything in the JS-only list, plus:

- [ ] `RumNativeConfiguration` (`features/RumConfigurationNative.ts`)
- [ ] `PartialInitializationConfiguration`
- [ ] iOS (skip for Android-only options):
  - `RNDdSdkConfiguration.swift`: the bridge parser `asDdSdkConfiguration()`, the JSON parser `asDdSdkConfigurationFromJSON()`, and `DefaultConfiguration`
  - `DdSdkConfiguration.swift`: the field
  - `DdSdkNativeInitialization.swift`: apply it in `buildRumConfiguration`
- [ ] Android (skip for iOS-only options):
  - `DdSdkConfigurationExt.kt`: `ReadableMap.asDdSdkConfiguration()`, `JSONDdSdkConfiguration.asDdSdkConfiguration()`, and `DefaultConfiguration`
  - `DdSdkConfiguration.kt`: the field, in `RumConfiguration` and `JSONRumConfiguration`
  - `DdSdkNativeInitialization.kt`: apply it in `buildRumConfiguration`
- [ ] Fixtures: `ios/Tests/Fixtures/complete-configuration.json`; `android/src/test/resources/input/complete-configuration.json` and `android/src/test/kotlin/com/datadog/tools/unit/DdSdkConfigurationExt.kt`

## Rules

- **Native parsers treat every key as optional.** Read with `getXOrNull` (Kotlin) or `as? T` (Swift) and fall back to `DefaultConfiguration`. Not every path sends every key: older JS, the JSON file and the async path omit fields.
- **`undefined` can be a meaningful value.** If unset must keep the native SDK's own behavior, don't add a default in JS; pass `undefined` through and let the native side skip the setting.
- **Boolean defaults use `??`.** `option || DEFAULT` turns an explicit `false` into `true` when the default is `true`.
- **Defaults agree across layers.** `RUM_DEFAULTS`, the defaults in `buildPartialConfiguration`, and both `DefaultConfiguration` objects hold the same value.
- **Moving or renaming a key is a breaking change** for the JSON file and native-first init. Update both bridge parsers, both JSON parsers and `MIGRATION.md`.
- **Names follow the native SDKs.** Use the native option name and casing. Platform-specific options start with the platform (`nativeIos*`) and state "This option is specific to iOS" (or Android) in their JSDoc.
- **One option, one shape.** An option has the same name and structure in JS and in `datadog-configuration.json`. A feature is enabled by the presence of its option, not by a separate flag.
