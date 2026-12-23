/*
 * Unless explicitly stated otherwise all files in this repository are licensed under the Apache License Version 2.0.
 * This product includes software developed at Datadog (https://www.datadoghq.com/).
 * Copyright 2016-Present Datadog, Inc.
 */

/* eslint-disable @typescript-eslint/no-var-requires */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const {
    checkPackageFiles,
    checkPackage,
    checkElf,
    checkNativeTests
} = require('../check-artifacts');

const ROOT = path.resolve(__dirname, '../../..');
const CORE = [
    'package.json',
    'lib/commonjs/index.js',
    'lib/typescript/index.d.ts',
    'src/internal.ts',
    'internal/index.js',
    'internal/index.d.ts',
    'lib/commonjs/internal.js',
    'lib/typescript/internal.d.ts'
];
const VEGA = [
    'package.json',
    'lib/commonjs/index.js',
    'lib/typescript/index.d.ts',
    'CMakeLists.txt',
    'cmake/DatadogLoggingCompatibility.cmake',
    'react-native.config.js',
    'kepler/AutoLinkInit.cpp',
    'kepler/turbo-modules/http_js_proxy_client.cpp',
    'kepler/turbo-modules/uuid_urandom.cpp',
    ...['DdSdk', 'DdRum', 'DdLogs'].flatMap(name =>
        ['h', 'cpp'].map(
            ext => `kepler/turbo-modules/generated/${name}Spec.${ext}`
        )
    )
];
const entries = names =>
    names.map(name => ({ name: `package/${name}`, type: '-' }));
let temporary;

beforeEach(() => {
    temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'vega-ci-'));
});

afterEach(() => {
    fs.rmSync(temporary, { recursive: true, force: true });
});

test('requires core internal fallbacks and the Vega CMake helper', () => {
    expect(() => checkPackageFiles(entries(CORE), 'core')).not.toThrow();
    expect(() =>
        checkPackageFiles(
            entries(CORE.filter(name => name !== 'internal/index.js')),
            'core'
        )
    ).toThrow('internal/index.js');
    expect(() => checkPackageFiles(entries(VEGA), 'vega')).not.toThrow();
    expect(() =>
        checkPackageFiles(
            entries(VEGA.filter(name => !name.startsWith('cmake/'))),
            'vega'
        )
    ).toThrow('DatadogLoggingCompatibility.cmake');
});

test.each([
    'build/cached/CMakeLists.txt',
    'node_modules/dependency/index.js',
    'src/ddCredentials.ts',
    '../outside',
    'native.so',
    'buildinfo.json',
    'dist/kepler/armv7-debug/lib/libDatadogVega.so.debug'
])('rejects unwanted package member %s', name => {
    expect(() => checkPackageFiles(entries([...CORE, name]), 'core')).toThrow();
});

test('allows complete prebuilt libraries but rejects missing variants and symbols', () => {
    const files = [...VEGA, 'dist/kepler/tm-manifest.json'];
    const variants = [];
    for (const arch of ['armv7', 'aarch64', 'x86_64']) {
        for (const mode of ['debug', 'release']) {
            files.push(`dist/kepler/${arch}-${mode}/lib/libDatadogVega.so`);
            variants.push({
                arch,
                variant: mode,
                directoryPath: `${arch}-${mode}`
            });
        }
    }
    const manifest = () => ({ fileSets: { native: variants } });
    expect(() =>
        checkPackageFiles(entries(files), 'vega', manifest)
    ).not.toThrow();
    expect(() =>
        checkPackageFiles(
            entries(files.filter(name => !name.includes('armv7-debug/lib/'))),
            'vega',
            manifest
        )
    ).toThrow('armv7-debug');
    expect(() =>
        checkPackageFiles(entries(files), 'vega', () => ({
            fileSets: { native: variants.slice(1) }
        }))
    ).toThrow('Incomplete native manifest');
    expect(() =>
        checkPackageFiles(
            entries([
                ...files,
                'dist/kepler/armv7-debug/lib/libDatadogVega.so.debug'
            ]),
            'vega',
            manifest
        )
    ).toThrow('Build output');
});

test('reads actual archives and rejects symbolic links without extracting them', () => {
    for (const name of CORE) {
        const filename = path.join(temporary, 'package', name);
        fs.mkdirSync(path.dirname(filename), { recursive: true });
        fs.writeFileSync(filename, 'fixture');
    }
    const archive = path.join(temporary, 'core.tgz');
    const pack = () =>
        execFileSync('tar', ['-czf', archive, '-C', temporary, 'package']);
    pack();
    expect(() => checkPackage(archive, 'core')).not.toThrow();
    fs.symlinkSync(
        'internal/index.js',
        path.join(temporary, 'package/link.js')
    );
    pack();
    expect(() => checkPackage(archive, 'core')).toThrow(
        'Unexpected package link'
    );
});

test('Yarn includes the root CMake file without cached dependency copies', () => {
    fs.mkdirSync(path.join(temporary, 'build/cached'), { recursive: true });
    fs.writeFileSync(path.join(temporary, 'CMakeLists.txt'), '# root\n');
    fs.writeFileSync(
        path.join(temporary, 'build/cached/CMakeLists.txt'),
        '# cached\n'
    );
    const { files } = JSON.parse(
        fs.readFileSync(
            path.join(ROOT, 'packages/react-native-vega/package.json'),
            'utf8'
        )
    );
    fs.writeFileSync(
        path.join(temporary, 'package.json'),
        JSON.stringify({
            name: 'vega-ci-pack-fixture',
            version: '1.0.0',
            files
        })
    );
    fs.writeFileSync(path.join(temporary, 'yarn.lock'), '');
    const output = execFileSync(
        process.execPath,
        [
            path.join(ROOT, '.yarn/releases/yarn-3.4.1.cjs'),
            'pack',
            '--dry-run',
            '--json'
        ],
        { cwd: temporary, encoding: 'utf8' }
    );
    const names = output
        .trim()
        .split('\n')
        .map(line => JSON.parse(line).location);
    expect(names).toContain('CMakeLists.txt');
    expect(names).not.toContain('build/cached/CMakeLists.txt');
});

test.each([
    ['armv7', 40],
    ['aarch64', 183],
    ['x86_64', 62]
])('checks ELF architecture for %s', (architecture, machine) => {
    const filename = path.join(temporary, 'library.so');
    const header = Buffer.alloc(20);
    Buffer.from([0x7f, 0x45, 0x4c, 0x46]).copy(header);
    header[5] = 1;
    header.writeUInt16LE(machine, 18);
    fs.writeFileSync(filename, header);
    expect(() => checkElf(filename, architecture)).not.toThrow();
    expect(() =>
        checkElf(filename, architecture === 'armv7' ? 'aarch64' : 'armv7')
    ).toThrow('Wrong ELF architecture');
    fs.writeFileSync(filename, 'not an ELF file');
    expect(() => checkElf(filename, architecture)).toThrow();
});

test('rejects native test discovery that silently omits optional suites', () => {
    const filename = path.join(temporary, 'tests.json');
    fs.writeFileSync(
        filename,
        JSON.stringify({ tests: [{ name: 'HttpJsProxy' }] })
    );
    expect(() => checkNativeTests(filename)).toThrow(
        'all five Vega host tests'
    );
    const tests = [
        'HttpJsProxy',
        'AttributeConverter',
        'SdkInitialization',
        'LoggingConfiguration',
        'CrashReportingConfiguration'
    ].map(name => ({ name }));
    fs.writeFileSync(filename, JSON.stringify({ tests }));
    expect(() => checkNativeTests(filename)).not.toThrow();
});

test('a failed build fails the shell job and retains its log despite tee succeeding', () => {
    const result = spawnSync(
        'bash',
        [
            '-c',
            'source "$1"; ARTIFACTS="$2"; run expected-failure node -e \'console.error("build failed"); process.exit(7)\'',
            'vega-ci-test',
            path.join(ROOT, 'scripts/vega/ci.sh'),
            temporary
        ],
        { encoding: 'utf8' }
    );
    expect(result.status).toBe(7);
    expect(
        fs.readFileSync(
            path.join(temporary, 'logs/expected-failure.log'),
            'utf8'
        )
    ).toContain('build failed');
});
