import { type ChildProcess, spawn } from 'node:child_process';

import {
    createSpectrumParser,
    spectrumAnalysis,
    type SpectrumFrame,
    spectrumHz,
} from '../player/mpv-spectrum';

export interface CastSpectrumOptions {
    onError: (message: string, error: unknown) => void;
    send: (db: number[]) => void;
}

interface Position {
    seconds: number;
    // An address FFmpeg can read the track from.
    url: string;
}

// Speakers report their position once a second, and not to the millisecond. Smaller differences
// are left alone, so that the picture doesn't stutter.
const TOLERANCE = 0.1;

// The speaker only plays the audio, so FFmpeg listens to the same track at the same pace on this
// computer, and each result is shown when the speaker gets to it.
export function createCastSpectrum({ onError, send }: CastSpectrumOptions) {
    let ffmpeg: ChildProcess | undefined;
    let timer: NodeJS.Timeout | undefined;
    let frames: SpectrumFrame[] = [];
    let url = '';
    // Where in the track the speaker was at performance.now() = 0.
    let origin = 0;
    // The part of the track FFmpeg has been through.
    let from = 0;
    let until = 0;
    let failed = '';

    const now = () => origin + performance.now() / 1000;

    function stop() {
        clearInterval(timer);
        timer = undefined;
        ffmpeg?.kill();
        ffmpeg = undefined;
        frames = [];
        url = '';
    }

    function tick() {
        const time = now();
        let due: SpectrumFrame | undefined;
        while (frames.length && frames[0].time <= time) due = frames.shift();
        if (due && time - due.time < 0.15) send(due.db);
    }

    function start(position: Position) {
        stop();
        url = position.url;
        from = until = position.seconds;
        const child = spawn(
            'ffmpeg',
            [
                ...['-v', 'error', '-nostdin'],
                // As fast as it plays, after a head start of a few seconds.
                ...['-readrate', '1', '-readrate_initial_burst', '4'],
                ...['-ss', String(position.seconds), '-i', position.url],
                ...[
                    '-filter_complex',
                    `[0:a:0]${spectrumAnalysis('ametadata=mode=print:file=-')}[out]`,
                ],
                ...['-map', '[out]', '-f', 'null', '-'],
            ],
            { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
        );
        ffmpeg = child;
        const parse = createSpectrumParser('');
        let partial = '';
        child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
            if (ffmpeg !== child) return;
            const lines = (partial + chunk).split('\n');
            partial = lines.pop()!;
            for (const line of lines) {
                const frame = parse(line);
                if (!frame) continue;
                frame.time += from;
                until = frame.time;
                frames.push(frame);
            }
        });
        let stderr = '';
        child.stderr.on('data', (data) => (stderr = (stderr + data).slice(-1000)));
        const fail = (error: Error) => {
            if (ffmpeg !== child) return;
            // Once per track: the next one may well work.
            failed = url;
            stop();
            onError('Could not analyze the track for the visualizer', error);
        };
        child.once('error', fail);
        child.once('close', (code) => {
            if (code) fail(new Error(stderr || `FFmpeg exited with code ${code}`));
        });
        timer = setInterval(tick, 500 / spectrumHz);
    }

    return {
        // Where the speaker is now, or undefined while there is nothing to show.
        follow(position?: Position) {
            if (!position) {
                stop();
                return;
            }
            if (position.url === failed) return;
            const next = position.seconds - performance.now() / 1000;
            if (Math.abs(next - origin) > TOLERANCE) origin = next;
            const covered = position.seconds >= from - 1 && position.seconds <= until + 5;
            if (position.url !== url || !covered) start(position);
        },
    };
}
