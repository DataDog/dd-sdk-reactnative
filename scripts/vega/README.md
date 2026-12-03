# Vega CI

The GitLab jobs in `.gitlab/vega.yml` cover one baseline: Vega SDK **0.23.9221**
and the example app's React Native **0.72.0**. The wider Vega/RN compatibility
matrix and device/runtime tests belong in the nightly test repository.

## Jobs

-   `test:vega-example` builds the JS workspaces, runs the CI-script regression
    tests, and checks the example's lint, types and unit tests. It also checks the
    core tarball, including the legacy `/internal` fallback.
-   `build-examples:vega` builds the SDK bridge, app-owned crash module and app in
    Debug and Release for `armv7`, `aarch64` and `x86_64`. Both modes run in the same
    workspace so packaging can include all six native variants. Release also runs
    all five C++ host tests: HTTP transport, attribute conversion, initialization,
    logging configuration and crash registration.

Both jobs follow the existing pipeline's non-benchmark rules and use its macOS
ARM64 runners. The build job uses a resource group to serialize SDK installation
and activation when runner accounts are shared. CI installs missing CMake and jq
with Homebrew. Node.js, Yarn, Git, curl and the macOS developer tools
must be available on the runner, as they are for the existing jobs.

## SDK setup

The baseline version is set in `ci.sh` as `SDK_VERSION`. An already active matching
SDK is reused. Otherwise, on CI, the script installs the Vega CLI from Amazon's
public installer if needed, installs the exact SDK noninteractively, and activates
it. Virtual-device installation is skipped. SDK installation or activation errors
fail the job; the selected version is checked before any builds.

The native bridge's `CMakeLists.txt` remains the source of the C++ SDK version.
Host tests reuse that production build's fetched C++ checkout and verify its tag.
They use selected Kepler, JSON, logger and Node API headers from the generated
sysroot, without exposing Linux libc headers to the macOS host compiler.

No local C++ checkout override, npm publishing credentials, or real app credentials
are needed. CI requires the ignored `example-vega/src/ddCredentials.ts` to contain
the credential template. Local checks copy the template only if the file is absent
and preserve an existing developer file.

See Amazon's [CI installation guide](https://developer.amazon.com/docs/vega/2.0/continuous-integration)
for runner requirements and installation details. A clean runner needs network
access to the Vega installer/SDK, npm dependencies and the pinned C++ dependencies.

## Validation and artifacts

Each app package must pass Vega's strict ABI validation and contain both native
modules plus the Hermes bundle. The checker verifies each library's ELF machine
and matches its build ID to the separate debug-symbol file.

Logs, packages, native libraries, debug symbols, source maps and SDK-version
metadata are saved under `.vega-ci/artifacts/`. GitLab retains them for one week,
including logs from failed runs. Debug and Release artifacts have separate folders.

The tarball checks reject local build caches, credentials and separate `.so.debug`
files. Required JS entries, core's internal fallback and Vega's CMake/native sources
must exist. Yarn matches an unanchored `CMakeLists.txt` by basename, so the package
uses `/CMakeLists.txt` to avoid including cached dependency copies.

**Prebuilt npm packaging is still RUM-20339.** The current SDK manifest ships source
files. Once it includes `dist/kepler`, the checker requires its native manifest and
all six prebuilt libraries, following the PoC contract. Those native libraries are
allowed; `.so.debug` files stay CI artifacts. A source-only package passing these
checks does not establish that the prebuilt npm distribution is ready to publish.

## Local commands

Install dependencies with `yarn install --immutable`, then run from the repo root:

```sh
bash scripts/vega/ci.sh js
# Activate SDK 0.23.9221 first. This builds and validates both modes:
bash scripts/vega/ci.sh build
# Run one mode while iterating (no combined-mode package validation):
bash scripts/vega/ci.sh build Release
# Recheck existing outputs:
bash scripts/vega/ci.sh native
bash scripts/vega/ci.sh validate Release
bash scripts/vega/ci.sh packages
```

Local native commands require the pinned SDK to already be active. They do not
install or switch it automatically. All generated CI files are ignored by Git.

`ci.sh` handles installation and build commands. `check-artifacts.js` uses Node.js
and the runner's `tar` tool for package and binary validation. Regression tests use
Jest with a Node environment, separate from the React Native test configuration:

```sh
yarn jest --config scripts/vega/jest.config.js --runInBand
```
