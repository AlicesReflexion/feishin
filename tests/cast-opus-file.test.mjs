import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { opusSize, probe, transcodeToOpus } from '../src/main/features/core/cast/opus-file.ts';

const skip = spawnSync('ffmpeg', ['-version']).error ? 'FFmpeg is not installed' : false;

function makeTrack(t, name, seconds, ...args) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-opus-'));
    t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
    const source = `anoisesrc=d=${seconds}:r=44100:a=0.3`;
    const file = path.join(dir, name);
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', source, ...args, file]);
    return { file, target: path.join(dir, 'out.ogg') };
}

async function readAll(opus, start = 0, end = opus.size - 1) {
    const chunks = [];
    for await (const chunk of opus.read(start, end)) chunks.push(chunk);
    return Buffer.concat(chunks);
}

test('knows the size of the file in advance', { skip }, async (t) => {
    // Around the ends of packets (960 samples) and pages (50 packets), with 312 samples up front.
    for (const samples of [1, 648, 649, 47688, 47689, 48000, 123457]) {
        const { file, target } = makeTrack(t, 'a.wav', samples / 48000 + 0.01);
        const opus = transcodeToOpus(file, samples / 48000, target);
        await opus.done;
        assert.equal(fs.statSync(target).size, opusSize(samples), `${samples} samples`);
        assert.equal(opus.size, opusSize(samples));
        await opus.remove();
    }
});

test('reads any part while the track is still being transcoded', { skip }, async (t) => {
    const { file, target } = makeTrack(t, 'a.m4a', 60, '-c:a', 'alac');
    const { contentType, seconds } = await probe(file);
    assert.equal(contentType, undefined);
    const opus = transcodeToOpus(file, seconds, target);
    const [whole, end] = await Promise.all([readAll(opus), readAll(opus, opus.size - 1000)]);
    assert.equal(whole.length, opus.size);
    assert.deepEqual(end, whole.subarray(-1000));

    const result = await probe(target);
    assert.equal(result.contentType, 'audio/ogg; codecs=opus');
    assert.ok(Math.abs(result.seconds - 60) < 0.02, `${result.seconds} s`);
    await opus.remove();
    assert.equal(fs.existsSync(target), false);
});

test('ends reads when it is removed or fails', { skip }, async (t) => {
    const { file, target } = makeTrack(t, 'a.wav', 120);
    const opus = transcodeToOpus(file, 120, target);
    const reading = assert.rejects(readAll(opus));
    await opus.remove();
    await reading;
    assert.equal(fs.existsSync(target), false);

    const missing = transcodeToOpus(`${file}.missing`, 5, target);
    await assert.rejects(missing.done, /No such file/);
    await assert.rejects(readAll(missing));
    await missing.remove();
});

test('tells what speakers can play', { skip }, async (t) => {
    const type = async (...args) => (await probe(makeTrack(t, ...args).file)).contentType;
    assert.deepEqual(
        await Promise.all([
            type('a.mp3', 1),
            type('a.flac', 1),
            type('hires.flac', 1, '-ar', '192000'),
            type('surround.flac', 1, '-ac', '6'),
            type('aac.m4a', 1, '-c:a', 'aac'),
            type('alac.m4a', 1, '-c:a', 'alac'),
            type('a.aiff', 1),
        ]),
        ['audio/mpeg', 'audio/flac', undefined, undefined, 'audio/mp4', undefined, undefined],
    );
});
