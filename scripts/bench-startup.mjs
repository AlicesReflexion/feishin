// Measures Feishin cold-start latency. Default mode uses an isolated empty profile
// (cold-start plumbing); pass --real-profile to measure against your real profile.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const parseIntArg = (name, raw, min) => {
    if (!/^\d+$/.test(raw)) {
        console.error(`Invalid ${name}: expected integer >= ${min}, got "${raw}"`);
        process.exit(1);
    }
    const n = Number(raw);
    if (n < min) {
        console.error(`Invalid ${name}: expected >= ${min}, got ${n}`);
        process.exit(1);
    }
    return n;
};

let values;
try {
    ({ values } = parseArgs({
        options: {
            exe: { default: 'dist/win-unpacked/Feishin.exe', type: 'string' },
            'real-profile': { default: false, type: 'boolean' },
            runs: { default: '5', type: 'string' },
            timeout: { default: '30000', type: 'string' },
            warmup: { default: '1', type: 'string' },
        },
        strict: true,
    }));
} catch (err) {
    console.error(err.message);
    process.exit(1);
}

const exePath = path.resolve(values.exe);
const runs = parseIntArg('--runs', values.runs, 1);
const warmup = parseIntArg('--warmup', values.warmup, 0);
const timeoutMs = parseIntArg('--timeout', values.timeout, 1000);
const realProfile = values['real-profile'];

if (!fs.existsSync(exePath)) {
    console.error(`Executable not found: ${exePath}`);
    console.error('Run `pnpm run package:dev` first, or pass --exe <path>.');
    process.exit(1);
}

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-bench-'));
const userDataDir = path.join(tempRoot, 'user-data');

const killTree = (child) => {
    if (process.platform === 'win32' && child.pid) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
        child.kill('SIGKILL');
    }
};

const pathsEqual = (a, b) => {
    const na = path.resolve(a);
    const nb = path.resolve(b);
    return process.platform === 'win32' ? na.toLowerCase() === nb.toLowerCase() : na === nb;
};

function runOnce(iteration) {
    return new Promise((resolve, reject) => {
        let settled = false;
        const finishResolve = (val) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(val);
        };
        const finishReject = (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(err);
        };

        const outFile = path.join(tempRoot, `run-${iteration}.json`);
        const env = {
            ...process.env,
            FEISHIN_BENCH_OUT: outFile,
            FEISHIN_BENCH_START_MS: String(Date.now()),
        };
        delete env.ELECTRON_RUN_AS_NODE;
        const childArgs = realProfile ? [] : [`--user-data-dir=${userDataDir}`];
        const child = spawn(exePath, childArgs, { env, stdio: 'ignore' });

        const timer = setTimeout(() => {
            killTree(child);
            finishReject(new Error(`Run ${iteration} timed out after ${timeoutMs} ms`));
        }, timeoutMs);

        child.on('error', (err) => {
            finishReject(err);
        });

        child.on('exit', (code) => {
            if (!fs.existsSync(outFile)) {
                finishReject(
                    new Error(
                        `Run ${iteration} exited (${code}) without writing benchmark file (is another Feishin instance running?)`,
                    ),
                );
                return;
            }
            try {
                finishResolve(JSON.parse(fs.readFileSync(outFile, 'utf8')));
            } catch (err) {
                finishReject(new Error(`Run ${iteration} produced invalid benchmark JSON: ${err.message}`));
            }
        });
    });
}

const median = (valuesList) => {
    const sorted = [...valuesList].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2
        ? sorted[mid]
        : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
};

const metrics = [
    ['spawn -> process start', (r) => r.spawnToProcessStartMs],
    ['process -> mainLoaded', (r) => r.marksSinceProcessStartMs?.mainLoaded],
    ['process -> appReady', (r) => r.marksSinceProcessStartMs?.appReady],
    ['process -> windowCreated', (r) => r.marksSinceProcessStartMs?.windowCreated],
    ['process -> loadCalled', (r) => r.marksSinceProcessStartMs?.loadCalled],
    ['process -> readyToShow', (r) => r.marksSinceProcessStartMs?.readyToShow],
    ['process -> interactive', (r) => r.marksSinceProcessStartMs?.rendererInteractive],
    ['renderer FCP', (r) => r.rendererMs?.firstContentfulPaintMs],
    ['renderer reactMounted', (r) => r.rendererMs?.reactMountedMs],
    ['TOTAL spawn -> interactive', (r) => r.totalSpawnToInteractiveMs],
];

try {
    console.log(`Benchmarking ${exePath} (${warmup} warmup + ${runs} measured runs)...`);
    let checkedIsolation = false;
    const checkIsolation = (res) => {
        if (checkedIsolation || realProfile) return;
        checkedIsolation = true;
        if (!res.userDataDir) {
            console.warn(
                'Warning: app did not report userDataDir; profile isolation could not be verified',
            );
            return;
        }
        if (!pathsEqual(res.userDataDir, userDataDir)) {
            console.warn(
                `Warning: expected isolated userDataDir ${userDataDir}, but app reported ${res.userDataDir}`,
            );
        }
    };

    for (let i = 0; i < warmup; i++) {
        checkIsolation(await runOnce(`warmup-${i}`));
    }

    const results = [];
    for (let i = 1; i <= runs; i++) {
        const res = await runOnce(i);
        checkIsolation(res);
        results.push(res);
        console.log(
            `  Run ${i}: total=${res.totalSpawnToInteractiveMs} ms (spawn->proc=${res.spawnToProcessStartMs} ms, proc->mainLoaded=${res.marksSinceProcessStartMs?.mainLoaded} ms, proc->readyToShow=${res.marksSinceProcessStartMs?.readyToShow} ms, proc->interactive=${res.marksSinceProcessStartMs?.rendererInteractive} ms)`,
        );
    }

    console.log('\nSummary (ms):');
    console.log(
        `${'Metric'.padEnd(30)} ${'p50'.padStart(8)} ${'min'.padStart(8)} ${'max'.padStart(8)}`,
    );
    console.log('-'.repeat(58));
    for (const [label, getter] of metrics) {
        const vals = results.map(getter).filter((v) => typeof v === 'number');
        if (!vals.length) continue;
        console.log(
            `${label.padEnd(30)} ${String(median(vals)).padStart(8)} ${String(Math.min(...vals)).padStart(8)} ${String(Math.max(...vals)).padStart(8)}`,
        );
    }
} finally {
    try {
        fs.rmSync(tempRoot, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 });
    } catch (err) {
        console.warn(`Warning: failed to remove temp profile ${tempRoot}: ${err.message}`);
    }
}
