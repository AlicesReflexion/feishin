// Node 22.18+ with TypeScript stripping enabled.
// pnpm exec node scripts/probe-mpv-spectrum.mjs [path-to-mpv]
// Uses MPV's FLAC encoder and file output. No audio device or music library needed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
    createSpectrumParser,
    spectrumBands,
    spectrumFilter,
    spectrumHz,
    spectrumTag,
} from '../src/main/features/core/player/mpv-spectrum.ts';

const bandCount = spectrumBands.length;
const duration = bandCount / 2;
const dir = mkdtempSync(join(tmpdir(), 'feishin-spectrum-'));
const run = (...args) =>
    execFileSync(process.argv[2] || 'mpv', ['--no-config', '--no-video', ...args], {
        encoding: 'utf8',
        timeout: 15000,
        windowsHide: true,
    });

function probe(rate, format) {
    const input = join(dir, `${rate}.flac`);
    let pass = 0;
    const tones = spectrumBands
        .map((hz, i) => `sin(2*PI*${hz}*t)*between(t,${i / 2},${i / 2 + 0.3})`)
        .join('+');
    run(
        '--oac=flac',
        '--o=' + input,
        `av://lavfi:aevalsrc='0.1*(${tones})|0.05*(${tones})':s=${rate}:d=${duration},aformat=sample_fmts=${format}:channel_layouts=stereo`,
    );

    function decode(filters) {
        const output = join(dir, `${rate}-${++pass}.raw`);
        const log = run(
            '--ao=pcm',
            '--ao-pcm-file=' + output,
            '--ao-pcm-waveheader=no',
            '--msg-level=ffmpeg=v',
            '--af=' + filters.filter(Boolean).join(','),
            input,
        );
        const pcm = readFileSync(output);
        assert.ok(pcm.length > 0);
        return { log, pcm };
    }

    for (const eq of ['', 'lavfi=[equalizer=f=250:width_type=o:w=1:g=-3],lavfi=[acompressor]']) {
        const baseline = decode([eq]);
        const { log, pcm } = decode([eq, spectrumFilter]);
        assert.ok(pcm.equals(baseline.pcm), 'Decoded samples changed');
        const formatLine = (text) => text.match(/AO: \[pcm\].+/)?.[0];
        assert.ok(formatLine(log)?.includes(`${rate}Hz stereo`));
        if (!eq) assert.ok(formatLine(log)?.endsWith(' ' + format));
        assert.equal(formatLine(log), formatLine(baseline.log));

        const parse = createSpectrumParser();
        const frames = log
            .split(/\r?\n/)
            .map((line) => parse(line.replace(/^\[ffmpeg\] /, '')))
            .filter(Boolean);
        // FLAC padding can span several windows. Use the actual decoded stereo duration.
        const sampleFormat = formatLine(log).trimEnd().split(' ').at(-1);
        const bytesPerSample = { s16: 2, s32: 4, float: 4, double: 8 }[sampleFormat];
        assert.ok(bytesPerSample, `Unexpected PCM format: ${sampleFormat}`);
        const decodedSeconds = pcm.length / (rate * 2 * bytesPerSample);
        assert.ok(
            Math.abs(frames.length - decodedSeconds * spectrumHz) <= 1,
            `Got ${frames.length} windows`,
        );
        frames.forEach((frame, index) => assert.equal(frame.time, index / spectrumHz));
        for (let i = 0; i < bandCount; i++) {
            const start = (i * spectrumHz) / 2;
            const { db } = frames[start + Math.round(0.15 * spectrumHz)];
            const strongestOther = Math.max(...db.filter((_, index) => index !== i));
            assert.ok(db[i] - strongestOther >= 5, `Poor separation at ${spectrumBands[i]} Hz`);
            const silence = frames[start + Math.round(0.4 * spectrumHz)];
            assert.ok(Math.max(...silence.db) < -60, 'Expected silence');
        }
        console.log(
            formatLine(log),
            eq ? 'EQ + compressor' : 'dry',
            pcm.length,
            'identical bytes,',
            frames.length,
            'windows',
        );
    }
}

function checkDroppedLines() {
    const parse = createSpectrumParser();
    const line = (text) => parse(`ametadata@${spectrumTag}: ${text}\n`);
    const band = (n) => line(`lavfi.astats.${n}.RMS_level=${n === 1 ? '-inf' : '-160.00'}`);
    for (const broken of [
        [1, 3],
        [1, 1],
        [2, 1],
    ]) {
        line('frame:0 pts:0 pts_time:0');
        for (const n of broken) assert.equal(band(n), undefined);
        for (let n = 2; n <= bandCount; n++) assert.equal(band(n), undefined);
    }
    line('frame:1 pts:1280 pts_time:0.027778');
    band(1);
    line('frame:2 pts:NOPTS pts_time:NOPTS');
    for (let n = 2; n <= bandCount; n++) assert.equal(band(n), undefined);
    line('frame:3 pts:3840 pts_time:0.083333');
    for (let n = 1; n < bandCount; n++) assert.equal(band(n), undefined);
    assert.deepEqual(band(bandCount), { db: Array(bandCount).fill(-120), time: 3 / spectrumHz });
}

try {
    checkDroppedLines();
    probe(44100, 's16');
    probe(48000, 's16');
    probe(96000, 's32');
    probe(192000, 's32');
} finally {
    rmSync(dir, { force: true, recursive: true });
}
