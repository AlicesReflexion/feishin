import type { Engraving, EngravingAnswer, EngravingRequest } from './engrave-worker';

import { logger } from '/@/renderer/utils/logger';

// It takes about 50 MB of memory, and is only needed for a moment
const IDLE_MS = 60_000;

let worker: null | Worker = null;
let nextId = 0;
let idle: ReturnType<typeof setTimeout>;
const waiting = new Map<number, (engraving: Engraving | null) => void>();

const stop = () => {
    worker?.terminate();
    worker = null;
    for (const resolve of waiting.values()) resolve(null);
    waiting.clear();
};

const start = () => {
    const started = new Worker(new URL('./engrave-worker.ts', import.meta.url), {
        type: 'module',
    });
    started.onmessage = ({ data: { engraving, id } }: MessageEvent<EngravingAnswer>) => {
        waiting.get(id)?.(engraving);
        waiting.delete(id);
        clearTimeout(idle);
        if (!waiting.size) idle = setTimeout(stop, IDLE_MS);
    };
    started.onerror = ({ message }) => {
        logger.error('Verovio stopped working', { error: message });
        stop();
    };
    return started;
};

// Null if it can't be drawn
export const engrave = (opening: EngravingRequest['opening']): Promise<Engraving | null> =>
    new Promise((resolve) => {
        clearTimeout(idle);
        worker ??= start();
        const id = nextId++;
        waiting.set(id, resolve);
        const { format, notation } = opening;
        worker.postMessage({ id, opening: { format, notation } } satisfies EngravingRequest);
    });
