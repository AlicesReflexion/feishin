import { app } from 'electron';
import { writeFileSync } from 'node:fs';

import log from '/@/main/logger';
import { type RendererStartupMarks } from '/@/shared/types/types';

const round1 = (ms: number) => Math.round(ms * 10) / 10;

// Anchor all main-process marks to process start via monotonic hrtime;
// spawnToProcessStartMs uses wall clock across parent/child processes.
const initNs = process.hrtime.bigint();
const initWallMs = Date.now();
const initUptimeMs = process.uptime() * 1000;
const PROCESS_START_NS = initNs - BigInt(Math.round(initUptimeMs * 1e6));
const PROCESS_START_WALL_MS = initWallMs - initUptimeMs;

const benchStartRaw = process.env.FEISHIN_BENCH_START_MS;
const benchStartMs = benchStartRaw ? Number(benchStartRaw) : NaN;
const spawnToProcessStartMs = Number.isFinite(benchStartMs)
    ? Math.max(0, round1(PROCESS_START_WALL_MS - benchStartMs))
    : undefined;

const marks: Record<string, number> = {};
let interactiveReceived = false;
let flushed = false;
let savedRendererMarks: RendererStartupMarks | undefined;
let benchFallbackTimer: NodeJS.Timeout | undefined;

const sinceProcessStartMs = () => round1(Number(process.hrtime.bigint() - PROCESS_START_NS) / 1e6);

const flushStartupTiming = (): void => {
    if (flushed) return;
    flushed = true;
    if (benchFallbackTimer) {
        clearTimeout(benchFallbackTimer);
        benchFallbackTimer = undefined;
    }

    const interactiveMs = marks.rendererInteractive ?? sinceProcessStartMs();
    const payload = {
        marksSinceProcessStartMs: { ...marks },
        ...(savedRendererMarks ? { rendererMs: savedRendererMarks } : {}),
        ...(spawnToProcessStartMs !== undefined
            ? {
                  spawnToProcessStartMs,
                  totalSpawnToInteractiveMs: round1(spawnToProcessStartMs + interactiveMs),
              }
            : {}),
    };

    const benchOut = process.env.FEISHIN_BENCH_OUT;
    if (benchOut) {
        log.info('Startup timings (ms)', payload);
        try {
            writeFileSync(
                benchOut,
                JSON.stringify({ ...payload, userDataDir: app.getPath('userData') }),
                'utf8',
            );
        } catch (error) {
            log.error('Failed to write startup benchmark output', error);
        }
        app.exit(0);
        return;
    }

    log.debug('Startup timings (ms)', payload);
};

export const markStartup = (name: string): void => {
    if (name in marks) return;
    marks[name] = sinceProcessStartMs();

    if (name === 'readyToShow' && interactiveReceived && !flushed) {
        flushStartupTiming();
    }
};

export const finishStartupTiming = (rendererMarks?: RendererStartupMarks): void => {
    if (interactiveReceived) return;
    interactiveReceived = true;
    savedRendererMarks = rendererMarks;
    marks.rendererInteractive = sinceProcessStartMs();

    if ('readyToShow' in marks || !process.env.FEISHIN_BENCH_OUT) {
        flushStartupTiming();
        return;
    }

    // In benchmark mode, wait briefly for ready-to-show so both marks are captured.
    benchFallbackTimer = setTimeout(flushStartupTiming, 2000);
};
