import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const load = async (file) =>
    (await runnerImport(path.resolve('src/main/features/core', file), { logLevel: 'error' }))
        .module;
const { createCastSpectrum } = await load('cast/cast-spectrum.ts');
const { createSpectrumParser, spectrumBands, spectrumTag } = await load('player/mpv-spectrum.ts');

const skip = spawnSync('ffmpeg', ['-version']).error ? 'FFmpeg is not installed' : false;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const loudest = (db) => spectrumBands[db.indexOf(Math.max(...db))];

test('reads the same results from FFmpeg and MPV', () => {
    const lines = [
        'frame:3    pts:3840    pts_time:0.0833333',
        ...spectrumBands.map((_, i) => `lavfi.astats.${i + 1}.RMS_level=${i ? -i : '-inf'}`),
    ];
    const read = (prefix, toLine) => {
        const parse = createSpectrumParser(prefix);
        return lines.map((line) => parse(toLine(line))).findLast(Boolean);
    };
    const direct = read('', (line) => line);
    assert.equal(direct.time, 3840 / 46080);
    assert.deepEqual(direct.db.slice(0, 3), [-120, -1, -2]);
    assert.deepEqual(read(undefined, (line) => `ametadata@${spectrumTag}: ${line}`), direct);
});

test('shows what the speaker is playing, also after a seek', { skip }, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-spectrum-'));
    const file = path.join(dir, 'a.flac');
    // 200 Hz for 20 s, then 2 kHz for 6 s, then 6 kHz
    const pitch = 'if(lt(t,20),200,if(lt(t,26),2000,6000))';
    const source = `aevalsrc='0.5*sin(2*PI*t*${pitch})':d=40:s=44100`;
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', source, file]);

    const shown = [];
    const errors = [];
    const spectrum = createCastSpectrum({
        onError: (_message, error) => errors.push(error),
        send: (db) => shown.push(loudest(db)),
    });
    t.after(async () => {
        spectrum.follow();
        await sleep(200);
        fs.rmSync(dir, { force: true, maxRetries: 5, recursive: true });
    });

    spectrum.follow({ seconds: 18, url: file });
    await sleep(1000);
    assert.ok(shown.length > 15 && shown.length < 40, `${shown.length} in a second`);
    assert.ok(shown.at(-1) > 180 && shown.at(-1) < 220, `${shown.at(-1)} Hz`);
    const seek = async (seconds, hz) => {
        shown.length = 0;
        spectrum.follow({ seconds, url: file });
        await sleep(600);
        assert.ok(shown.length > 8, `${shown.length} after a seek to ${seconds}`);
        assert.ok(Math.abs(shown.at(-1) / hz - 1) < 0.1, `${shown.at(-1)} Hz at ${seconds}`);
    };
    // Within what FFmpeg has analyzed, back to what was shown already, and just ahead of it
    await seek(21, 2000);
    await seek(17, 200);
    await seek(16.8, 200);
    await seek(22, 2000);
    // Again before FFmpeg has any results
    spectrum.follow({ seconds: 5, url: file });
    await seek(30, 6000);
    // To the start, at a time that JavaScript writes as 5e-7
    await seek(0.0000005, 200);

    spectrum.follow();
    const { length } = shown;
    await sleep(200);
    assert.equal(shown.length, length);

    spectrum.follow({ seconds: 0, url: `${file}.missing` });
    await sleep(500);
    spectrum.follow({ seconds: 1, url: `${file}.missing` });
    await sleep(300);
    assert.equal(errors.length, 1);
});
