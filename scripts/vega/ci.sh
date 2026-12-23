#!/usr/bin/env bash
# Unless explicitly stated otherwise all files in this repository are licensed
# under the Apache License Version 2.0.
# This product includes software developed at Datadog (https://www.datadoghq.com/).
# Copyright 2016-Present Datadog, Inc.

set -euo pipefail
shopt -s nullglob

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP="$ROOT/example-vega"
SDK="$ROOT/packages/react-native-vega"
WORK="$ROOT/.vega-ci"
ARTIFACTS="$WORK/artifacts"
SDK_VERSION="0.23.9221"
LOG_PREFIX=""

run() {
    local label="$1"
    shift
    mkdir -p "$ARTIFACTS/logs"
    {
        printf '[%s]' "$label"
        printf ' %q' "$@"
        printf '\n'
    } >&2
    "$@" 2>&1 | tee "$ARTIFACTS/logs/${LOG_PREFIX}${label}.log"
}

setup_sdk() {
    local metadata=""
    if command -v vega >/dev/null; then
        metadata="$(run sdk-version vega -v --json)"
        if [[ "$(jq -r '.sdkVersion' <<< "$metadata")" == "main@$SDK_VERSION" ]]; then
            printf '%s\n' "$metadata" > "$ARTIFACTS/versions.json"
            return
        fi
    fi
    if [[ -z "${CI:-}" ]]; then
        echo "Activate Vega $SDK_VERSION before running native checks" >&2
        return 1
    fi
    # Installation and activation are only automatic on the CI runner.
    if ! command -v vega >/dev/null; then
        run download-installer curl --fail --location --retry 3 \
            https://sdk-installer.vega.labcollab.net/get_vvm.sh \
            --output "$WORK/install-vega.sh"
        run install-cli env NONINTERACTIVE=true SKIP_SDK_INSTALL=true \
            SKIP_VVD_INSTALL=true VVM_INSTALL_DIR="$WORK/bin" \
            bash "$WORK/install-vega.sh"
        export PATH="$WORK/bin:$PATH"
    fi
    run install-sdk env NONINTERACTIVE=true SKIP_VVD_INSTALL=true \
        vega sdk install "main@$SDK_VERSION" --non-interactive
    run activate-sdk env NONINTERACTIVE=true SKIP_VVD_INSTALL=true \
        vega sdk use "main@$SDK_VERSION"
    metadata="$(run sdk-version vega -v --json)"
    if [[ "$(jq -r '.sdkVersion' <<< "$metadata")" != "main@$SDK_VERSION" ]]; then
        echo "The runner did not activate the pinned Vega SDK" >&2
        return 1
    fi
    printf '%s\n' "$metadata" > "$ARTIFACTS/versions.json"
}

prepare_js() {
    local credentials="$APP/src/ddCredentials.ts"
    local template="$APP/src/ddCredentials.example.ts"
    # Preserve local credentials, but prevent them from entering CI artifacts.
    if [[ -n "${CI:-}" && -f "$credentials" ]] && ! cmp -s "$credentials" "$template"; then
        echo "CI must build with the credential template, not local credentials" >&2
        return 1
    fi
    if [[ ! -f "$credentials" ]]; then
        cp "$template" "$credentials"
    fi
    run prepare yarn prepare
}

check_packages() {
    local kind
    local workspace
    local archive
    mkdir -p "$ARTIFACTS/packages"
    for kind in "$@"; do
        workspace="@datadog/mobile-react-native"
        if [[ "$kind" == vega ]]; then
            workspace="$workspace-vega"
        fi
        archive="$ARTIFACTS/packages/$kind.tgz"
        run "pack-$kind" yarn workspace "$workspace" pack --out "$archive"
        node "$ROOT/scripts/vega/check-artifacts.js" package "$archive" "$kind"
    done
}

check_js() {
    prepare_js
    run ci-script-tests yarn jest --config scripts/vega/jest.config.js --runInBand
    local command
    for command in lint typecheck test; do
        run "example-$command" yarn workspace dd-sdk-reactnative-example-vega "$command"
    done
    check_packages core
}

native_tests() {
    local mode
    mode="$(tr '[:upper:]' '[:lower:]' <<< "$1")"
    # Reuse the pinned release fetched by the production build.
    local version
    version="$(awk '/GIT_TAG/ {print $2; exit}' "$SDK/CMakeLists.txt")"
    local sources=("$SDK"/build/private/vodka/x86_64-"$mode"/*/_deps/datadog-src)
    if [[ -z "$version" || "${#sources[@]}" != 1 ]]; then
        echo "Cannot find the C++ SDK fetched by the native build" >&2
        return 1
    fi
    local tag
    tag="$(run cpp-version git -C "${sources[0]}" describe --exact-match --tags)"
    if [[ "$tag" != "$version" ]]; then
        echo "Native tests require C++ SDK $version, found $tag" >&2
        return 1
    fi
    local headers="$SDK/build/private/sysroot-x86_64/usr/include"
    local header
    for header in Kepler/turbomodule/KeplerTurboModule.h JsonContainer/JsonContainer.h Logger/Logger.h napi/node_api.h; do
        if [[ ! -f "$headers/$header" ]]; then
            echo "Missing Vega host-test header: $header" >&2
            return 1
        fi
    done
    # Linux libc headers must not shadow the macOS host compiler's headers.
    local overlay="$WORK/host-includes"
    mkdir -p "$overlay"
    local name
    for name in Kepler JsonContainer Logger; do
        if [[ -L "$overlay/$name" ]]; then
            rm "$overlay/$name"
        fi
        ln -s "$headers/$name" "$overlay/$name"
    done
    local build="$WORK/host-tests"
    run host-configure cmake -S "$SDK/tests" -B "$build" \
        "-DDATADOG_CPP_SOURCE_DIR=${sources[0]}" "-DKEPLER_INCLUDE_DIR=$overlay" \
        "-DNODE_API_INCLUDE_DIR=$headers/napi" -DVEGA_TEST_INITIALIZATION=ON \
        -DVEGA_TEST_LOGGING_CONFIGURATION=ON -DVEGA_TEST_CRASH_CONFIGURATION=ON
    run host-build cmake --build "$build" --parallel 4
    run host-test-list ctest --test-dir "$build" --show-only=json-v1 > "$WORK/native-tests.json"
    node "$ROOT/scripts/vega/check-artifacts.js" native-tests "$WORK/native-tests.json"
    run host-tests ctest --test-dir "$build" --output-on-failure \
        --output-junit "$ARTIFACTS/host-tests.xml"
}

build() {
    setup_sdk
    prepare_js
    local modes=(Debug Release)
    if [[ -n "$1" ]]; then
        modes=("$1")
    fi
    local mode
    for mode in "${modes[@]}"; do
        LOG_PREFIX="$(tr '[:upper:]' '[:lower:]' <<< "$mode")-"
        (cd "$SDK" && run sdk-build vega build -b "$mode")
        if [[ "$mode" == Release ]]; then
            native_tests "$mode"
        fi
        (cd "$APP/native-modules/vega-sample-crash" && run crash-module-build vega build -b "$mode")
        (cd "$APP" && run app-build yarn exec react-native build-vega --build-type "$mode" --max-workers 2)
        node "$ROOT/scripts/vega/check-artifacts.js" app "$mode"
    done
    LOG_PREFIX=""
    if [[ -z "$1" ]]; then
        # Published native payloads require both modes in the same package.
        check_packages core vega
    fi
}

main() {
    local action="${1:-}"
    local mode="${2:-}"
    if [[ "$#" -gt 2 || ( -n "$mode" && "$mode" != Debug && "$mode" != Release ) ]]; then
        echo "Usage: bash scripts/vega/ci.sh {js|build|native|packages|validate|setup} [Debug|Release]" >&2
        return 1
    fi
    cd "$ROOT"
    mkdir -p "$ARTIFACTS"
    case "$action" in
        js) check_js ;;
        build) build "$mode" ;;
        native) native_tests "${mode:-Release}" ;;
        packages) check_packages core vega ;;
        validate) node scripts/vega/check-artifacts.js app "${mode:-Release}" ;;
        setup) setup_sdk ;;
        *) echo "Unknown Vega CI action: $action" >&2; return 1 ;;
    esac
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    main "$@"
fi
