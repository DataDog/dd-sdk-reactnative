/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

/* eslint-disable @typescript-eslint/no-var-requires */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const SDK = path.join(ROOT, 'packages/react-native-vega');
const APP = path.join(ROOT, 'example-vega');
const ARTIFACTS = path.join(ROOT, '.vega-ci/artifacts');
const ARCHITECTURES = { armv7: 40, aarch64: 183, x86_64: 62 };

function run(label, command, args, output) {
    const logs = path.join(ARTIFACTS, 'logs');
    fs.mkdirSync(logs, { recursive: true });
    const descriptor = output ? fs.openSync(output, 'w') : undefined;
    let result;
    try {
        result = spawnSync(command, args, {
            encoding: 'utf8',
            maxBuffer: 32 * 1024 * 1024,
            stdio: ['ignore', descriptor ?? 'pipe', 'pipe']
        });
    } finally {
        if (descriptor !== undefined) {
            fs.closeSync(descriptor);
        }
    }
    fs.writeFileSync(
        path.join(logs, `${label}.log`),
        (result.stdout || '') + (result.stderr || '')
    );
    if (result.error || result.status !== 0) {
        throw new Error(
            `${label} failed: ${
                result.error?.message || result.stderr || result.status
            }`
        );
    }
    return result.stdout || '';
}

function checkPackageFiles(entries, kind, readManifest) {
    if (!['core', 'vega'].includes(kind)) {
        throw new Error(`Unknown package: ${kind}`);
    }
    const required = new Set([
        'package.json',
        'lib/commonjs/index.js',
        'lib/typescript/index.d.ts',
        ...(kind === 'core'
            ? [
                  'src/internal.ts',
                  'internal/index.js',
                  'internal/index.d.ts',
                  'lib/commonjs/internal.js',
                  'lib/typescript/internal.d.ts'
              ]
            : [
                  'CMakeLists.txt',
                  'cmake/DatadogLoggingCompatibility.cmake',
                  'react-native.config.js',
                  'kepler/AutoLinkInit.cpp',
                  'kepler/turbo-modules/http_js_proxy_client.cpp',
                  'kepler/turbo-modules/uuid_urandom.cpp',
                  ...['DdSdk', 'DdRum', 'DdLogs'].flatMap(module =>
                      ['h', 'cpp'].map(
                          ext =>
                              `kepler/turbo-modules/generated/${module}Spec.${ext}`
                      )
                  )
              ])
    ]);
    const names = new Set();
    for (const { name: entry, type } of entries) {
        const parts = entry.split('/');
        if (parts[0] !== 'package' || parts.includes('..')) {
            throw new Error(`Unexpected package path: ${entry}`);
        }
        if (type === 'd') {
            continue;
        }
        if (type !== '-') {
            throw new Error(`Unexpected package link: ${entry}`);
        }
        const name = parts.slice(1).join('/');
        const basename = path.posix.basename(name);
        const nativePayload =
            kind === 'vega' && name.startsWith('dist/kepler/');
        const nativeLibrary =
            nativePayload &&
            /^dist\/kepler\/(armv7|aarch64|x86_64)-(debug|release)\/lib\/libDatadogVega\.so$/.test(
                name
            );
        if (
            parts.some(part =>
                ['build', 'node_modules', '.git'].includes(part)
            ) ||
            (parts.includes('dist') && !nativePayload) ||
            ['CMakeUserPresets.json', 'buildinfo.json'].includes(basename) ||
            basename.startsWith('ddCredentials') ||
            /\.(tgz|vpkg|so\.debug)$/.test(name) ||
            (name.endsWith('.so') && !nativeLibrary)
        ) {
            throw new Error(
                `Build output or local file in ${kind} package: ${name}`
            );
        }
        names.add(name);
    }
    // RUM-20339 adds prebuilt npm packaging. Validate its complete layout once present.
    if (
        kind === 'vega' &&
        [...names].some(name => name.startsWith('dist/kepler/'))
    ) {
        const manifest = 'dist/kepler/tm-manifest.json';
        required.add(manifest);
        const variants = names.has(manifest)
            ? readManifest(manifest).fileSets?.native || []
            : [];
        for (const arch of Object.keys(ARCHITECTURES)) {
            for (const mode of ['debug', 'release']) {
                required.add(
                    `dist/kepler/${arch}-${mode}/lib/libDatadogVega.so`
                );
                if (
                    !variants.some(
                        entry =>
                            entry.arch === arch &&
                            entry.variant === mode &&
                            entry.directoryPath === `${arch}-${mode}`
                    )
                ) {
                    throw new Error(
                        'Incomplete native manifest: both modes and all three architectures are required'
                    );
                }
            }
        }
    }
    const missing = [...required].filter(name => !names.has(name));
    if (missing.length) {
        throw new Error(`Missing ${kind} package files: ${missing.join(', ')}`);
    }
    return names.size;
}

function checkPackage(archive, kind) {
    // List and read members without extracting package-controlled paths to disk.
    const names = run(`list-${kind}`, 'tar', ['-tzf', archive])
        .trim()
        .split('\n');
    const types = run(`types-${kind}`, 'tar', ['-tvzf', archive])
        .trim()
        .split('\n');
    if (names.length !== types.length) {
        throw new Error('Inconsistent package archive listing');
    }
    const count = checkPackageFiles(
        names.map((name, index) => ({ name, type: types[index][0] })),
        kind,
        name =>
            JSON.parse(
                run(`manifest-${kind}`, 'tar', [
                    '-xOzf',
                    archive,
                    `package/${name}`
                ])
            )
    );
    console.info(`Checked ${kind} tarball: ${count} files`);
}

function checkElf(filename, architecture) {
    const descriptor = fs.openSync(filename, 'r');
    const header = Buffer.alloc(20);
    let length;
    try {
        length = fs.readSync(descriptor, header, 0, header.length, 0);
    } finally {
        fs.closeSync(descriptor);
    }
    if (
        length !== 20 ||
        !header.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46])) ||
        header[5] !== 1 ||
        header.readUInt16LE(18) !== ARCHITECTURES[architecture]
    ) {
        throw new Error(
            `Wrong ELF architecture for ${path.basename(
                filename
            )}: expected ${architecture}`
        );
    }
}

function checkNativeTests(filename) {
    const names = new Set(
        JSON.parse(fs.readFileSync(filename, 'utf8')).tests.map(
            test => test.name
        )
    );
    const required = [
        'HttpJsProxy',
        'AttributeConverter',
        'SdkInitialization',
        'LoggingConfiguration',
        'CrashReportingConfiguration'
    ];
    if (required.some(name => !names.has(name))) {
        throw new Error('The native job must run all five Vega host tests');
    }
}

function validateApp(buildType) {
    if (!['Debug', 'Release'].includes(buildType)) {
        throw new Error(`Unknown build type: ${buildType}`);
    }
    const mode = buildType.toLowerCase();
    const readelf = path.join(
        SDK,
        'build/private/toolchain/x86_64/mac/bin/llvm-readelf'
    );
    const buildId = (filename, label) => {
        const notes = run(`${mode}-${label}`, readelf, ['--notes', filename]);
        const id = /Build ID: ([0-9a-f]+)/.exec(notes)?.[1];
        if (!id) {
            throw new Error(`Missing native build ID: ${filename}`);
        }
        return id;
    };
    for (const arch of Object.keys(ARCHITECTURES)) {
        const built = path.join(APP, `build/${arch}-${mode}`);
        const packages = fs
            .readdirSync(built)
            .filter(name => name.endsWith('.vpkg'));
        if (packages.length !== 1) {
            throw new Error(`Expected one ${arch} ${buildType} app package`);
        }
        const archive = path.join(built, packages[0]);
        run(`${mode}-validate-${arch}`, 'vega', [
            'exec',
            'vpt',
            'validate',
            archive
        ]);
        const entries = new Set(
            run(`${mode}-contents-${arch}`, 'vega', [
                'exec',
                'vpt',
                'show-contents',
                archive
            ])
                .trim()
                .split('\n')
        );
        if (!entries.has('bundle/index.hermes.bundle')) {
            throw new Error(`Missing Hermes bundle in ${arch} app package`);
        }
        const destination = path.join(ARTIFACTS, buildType, arch);
        fs.mkdirSync(destination, { recursive: true });
        fs.copyFileSync(archive, path.join(destination, packages[0]));
        for (const library of ['libDatadogVega.so', 'libVegaSampleCrash.so']) {
            const entry = `lib/${arch}/${library}`;
            if (!entries.has(entry)) {
                throw new Error(`Missing ${entry} in app package`);
            }
            const binary = path.join(destination, library);
            run(
                `${mode}-extract-${arch}-${library}`,
                'tar',
                ['-xOf', archive, entry],
                binary
            );
            const symbols = path.join(built, 'debug', `${library}.debug`);
            checkElf(binary, arch);
            checkElf(symbols, arch);
            if (
                buildId(binary, `id-${arch}-${library}`) !==
                buildId(symbols, `symbols-${arch}-${library}`)
            ) {
                throw new Error(`Debug symbols do not match ${library}`);
            }
            fs.copyFileSync(
                symbols,
                path.join(destination, `${library}.debug`)
            );
        }
        console.info(
            `Validated ${buildType} ${arch} app, libraries and symbols`
        );
    }
    const maps = path.join(APP, `build/debugging/${buildType}/srcmap`);
    if (!fs.existsSync(path.join(maps, 'index.bundle.map'))) {
        throw new Error('Missing JavaScript source map');
    }
    fs.cpSync(maps, path.join(ARTIFACTS, buildType, 'sourcemaps'), {
        recursive: true
    });
    fs.copyFileSync(
        path.join(APP, `build/lib/rn-bundles/${buildType}/index.hermes.bundle`),
        path.join(ARTIFACTS, buildType, 'index.hermes.bundle')
    );
}

module.exports = {
    checkPackageFiles,
    checkPackage,
    checkElf,
    checkNativeTests
};

if (require.main === module) {
    const [, , action, argument, kind] = process.argv;
    try {
        if (action === 'package') {
            checkPackage(argument, kind);
        } else if (action === 'app') {
            validateApp(argument);
        } else if (action === 'native-tests') {
            checkNativeTests(argument);
        } else {
            throw new Error(`Unknown artifact check: ${action}`);
        }
    } catch (error) {
        console.error(`Vega artifact check failed: ${error.message}`);
        process.exitCode = 1;
    }
}
