import { createConnection } from 'node:net';

import { createSpectrumParser, type SpectrumFrame, spectrumHz, spectrumTag } from './mpv-spectrum';

// MPV decodes ahead of the exclusive output device. Keep this client separate
// from node-mpv so verbose logs never enter the playback command stream.
export function subscribeMpvSpectrum(
    path: string,
    send: (db: number[]) => void,
    onError: () => void,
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

    const command = (...args: unknown[]) => {
        if (socket.writable && !socket.writableNeedDrain) {
            socket.write(JSON.stringify({ command: args, request_id: generation }) + '\n');
        }
    };

    function reset() {
        generation++;
        anchor = NaN;
        frames.length = 0;
        parse = createSpectrumParser();
    }

    function tick() {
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
            if (frames.length >= spectrumHz) frames.shift();
            frames.push(frame);
        } else if (message?.event === 'seek' || message?.event === 'start-file') {
            reset();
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
    socket.once('error', onError);
    socket.once('close', () => clearInterval(timer));

    return () => {
        clearInterval(timer);
        socket.destroy();
    };
}
