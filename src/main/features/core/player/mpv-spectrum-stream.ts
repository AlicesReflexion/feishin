import { createConnection } from 'node:net';

import { createSpectrumParser, type SpectrumFrame, spectrumHz, spectrumTag } from './mpv-spectrum';

// MPV decodes ahead of the exclusive output device. Keep this client separate
// from node-mpv so verbose logs never enter the playback command stream.
export function subscribeMpvSpectrum(
    path: string,
    send: (db: number[]) => void,
    onDisconnect: () => void,
) {
    const socket = createConnection(path);
    const frames: SpectrumFrame[] = [];
    let parse = createSpectrumParser();
    let speed = 1;
    let anchor = NaN;
    let sampled = 0;
    let generation = 1;
    let timer: NodeJS.Timeout | undefined;
    let active = false;
    let closed = false;
    let idle = false;
    let gapless = false;

    const command = (...args: unknown[]) => {
        if (socket.writable && !(socket.writableNeedDrain && args[0] === 'get_property')) {
            socket.write(JSON.stringify({ command: args, request_id: generation }) + '\n');
        }
    };

    function reset(keepTail = false) {
        generation++;
        anchor = NaN;
        sampled = -Infinity;
        if (keepTail && frames.length) {
            // MPV starts decoding the next file before the old audio reaches
            // the DAC. Its new audio-pts is negative until that tail finishes.
            const end = frames[frames.length - 1].time + 1 / spectrumHz;
            for (const frame of frames) frame.time -= end;
        } else {
            frames.length = 0;
        }
        gapless = false;
        parse = createSpectrumParser();
    }

    function tick() {
        if (idle) return;
        const now = performance.now();
        if (now - sampled >= 250) {
            command('get_property', 'audio-pts');
            sampled = now;
        }
        if (!Number.isFinite(anchor)) return;
        const time = anchor + (now * speed) / 1000;
        let due: SpectrumFrame | undefined;
        while (frames.length && frames[0].time <= time) due = frames.shift();
        if (due && time - due.time < 0.15) send(due.db);
    }

    function setActive(enabled: boolean) {
        if (enabled === active || socket.destroyed) return;
        active = enabled;
        reset();
        clearInterval(timer);
        command('request_log_messages', enabled ? 'v' : 'no');
        if (enabled) {
            command('get_property', 'audio-pts');
            // Leave headroom for coarse Windows timers. Only dispatch when a new window is due.
            timer = setInterval(tick, 500 / spectrumHz);
        }
    }

    function receive(line: string) {
        let message;
        try {
            message = JSON.parse(line);
        } catch {
            return;
        }
        if (message?.event === 'property-change' && message.name === 'af') {
            setActive(
                Array.isArray(message.data) &&
                    message.data.some(
                        (af: { enabled?: boolean; label?: string }) =>
                            af?.label === spectrumTag && af.enabled !== false,
                    ),
            );
        } else if (message?.event === 'log-message' && active) {
            if (message.prefix !== 'ffmpeg' || typeof message.text !== 'string') return;
            const frame = parse(message.text);
            if (!frame) return;
            // Leave room for larger audio buffers and playback above 1x.
            if (frames.length && frame.time < frames[frames.length - 1].time) reset();
            if (frames.length >= 8 * spectrumHz) frames.shift();
            frames.push(frame);
        } else if (message?.event === 'end-file') {
            gapless = message.reason === 'eof';
        } else if (message?.event === 'start-file') {
            reset(gapless);
        } else if (message?.event === 'seek') {
            reset();
        } else if (message?.event === 'property-change' && message.name === 'core-idle') {
            idle = message.data;
            anchor = NaN;
            if (active && !idle) command('get_property', 'audio-pts');
        } else if (message?.event === 'playback-restart') {
            if (active) command('get_property', 'audio-pts');
        } else if (message?.event === 'property-change' && message.name === 'speed') {
            speed = message.data || 1;
            anchor = NaN;
            if (active) command('get_property', 'audio-pts');
        } else if (message?.request_id === generation && typeof message.data === 'number') {
            anchor = message.data - (performance.now() * speed) / 1000;
        }
    }

    socket.once('connect', () => {
        command('observe_property', 1, 'speed');
        command('observe_property', 2, 'af');
        command('observe_property', 3, 'core-idle');
    });

    // A JSON line can span pipe reads. Drop oversized unrelated logs.
    let partial: null | string = '';
    socket.setEncoding('utf8').on('data', (chunk: string) => {
        const lines = chunk.split('\n');
        const tail = lines.pop()!;
        for (const line of lines) {
            if (partial !== null && partial.length + line.length <= 16384) receive(partial + line);
            partial = '';
        }
        partial = partial !== null && partial.length + tail.length <= 16384 ? partial + tail : null;
    });
    socket.on('error', () => socket.destroy());
    socket.once('close', () => {
        clearInterval(timer);
        if (!closed) onDisconnect();
    });

    return () => {
        closed = true;
        clearInterval(timer);
        socket.destroy();
    };
}
