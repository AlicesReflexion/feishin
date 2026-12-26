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
    // 200 Hz for 20 s, then 2 kHz
    const source = "aevalsrc='0.5*sin(2*PI*t*if(lt(t,20),200,2000))':d=40:s=44100";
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
    // Ahead of what FFmpeg has analyzed
    spectrum.follow({ seconds: 32, url: file });
    await sleep(600);
    assert.ok(shown.at(-1) > 1800 && shown.at(-1) < 2200, `${shown.at(-1)} Hz`);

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
