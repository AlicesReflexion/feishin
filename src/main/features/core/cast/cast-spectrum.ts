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
// A result that is older than this is not shown anymore.
const LATE = 0.15;
// How long FFmpeg gets for its first result.
const START_SECONDS = 5;

// The speaker only plays the audio, so FFmpeg listens to the same track at the same pace on this
// computer, and each result is shown when the speaker gets to it.
export function createCastSpectrum({ onError, send }: CastSpectrumOptions) {
    let ffmpeg: ChildProcess | undefined;
    let timer: NodeJS.Timeout | undefined;
    let frames: SpectrumFrame[] = [];
    let url = '';
    // Where in the track the speaker was at performance.now() = 0.
    let origin = 0;
    // How far FFmpeg has got, if it has any results yet.
    let until: number | undefined;
    let started = 0;
    let finished = false;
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
        if (due && time - due.time < LATE) send(due.db);
    }

    function start(position: Position) {
        stop();
        url = position.url;
        until = undefined;
        started = performance.now();
        finished = false;
        const child = spawn(
            'ffmpeg',
            [
                ...['-v', 'error', '-nostdin'],
                // As fast as it plays, after a head start of a few seconds.
                ...['-readrate', '1', '-readrate_initial_burst', '4'],
                ...['-ss', position.seconds.toFixed(3), '-i', position.url],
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
                frame.time += position.seconds;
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
            else if (ffmpeg === child) finished = true;
        });
        timer = setInterval(tick, 500 / spectrumHz);
    }

    // Whether the results for this moment are there or on their way. FFmpeg goes on at the pace of
    // the speaker, so it never catches up once it is behind.
    function isCovered(time: number) {
        if (until === undefined) return performance.now() - started < START_SECONDS * 1000;
        const earliest = frames[0]?.time ?? until;
        return time >= earliest - 0.5 && (finished || time <= until + LATE);
    }

    return {
        // Where the speaker is now, or undefined while there is nothing to show.
        follow(position?: Position) {
            if (!position) {
                stop();
                return;
            }
            if (position.url === failed) return;
            failed = '';
            const next = position.seconds - performance.now() / 1000;
            if (Math.abs(next - origin) > TOLERANCE) origin = next;
            if (position.url !== url || !isCovered(position.seconds)) start(position);
        },
    };
}
