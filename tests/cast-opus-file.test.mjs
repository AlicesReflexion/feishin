import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { probe, transcodeToOpus } from '../src/main/features/core/cast/opus-file.ts';

const skip = spawnSync('ffmpeg', ['-version']).error ? 'FFmpeg is not installed' : false;

function makeTrack(t, name, seconds, ...args) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-opus-'));
    t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
    const source = `anoisesrc=d=${seconds}:r=44100:a=0.3`;
    const file = path.join(dir, name);
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', source, ...args, file]);
    return { file, target: path.join(dir, 'out.webm') };
}

async function readAll(opus, start = 0, end = opus.size - 1) {
    const chunks = [];
    for await (const chunk of opus.read(start, end)) chunks.push(chunk);
    return Buffer.concat(chunks);
}

test('has the announced size and length, whatever the length', { skip }, async (t) => {
    await Promise.all(
        [0.02, 0.5, 1, 59.99, 61.234].map(async (seconds) => {
            const { file, target } = makeTrack(t, 'a.wav', seconds + 0.1);
            const opus = transcodeToOpus(file, seconds, target);
            await opus.done;
            assert.equal(fs.statSync(target).size, opus.size);
            const args = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0'];
            const duration = Number(execFileSync('ffprobe', [...args, target]));
            assert.ok(Math.abs(duration - seconds) < 0.03, `${duration} of ${seconds} s`);
            // Decodes to the end without complaints about the filler
            const decoded = spawnSync('ffmpeg', ['-v', 'warning', '-i', target, '-f', 'null', '-']);
            assert.equal(String(decoded.stderr), '');
            await opus.remove();
        }),
    );
});

test('reads any part while the track is still being transcoded', { skip }, async (t) => {
    const { file, target } = makeTrack(t, 'a.m4a', 120, '-c:a', 'alac');
    const { contentType, seconds } = await probe(file);
    assert.equal(contentType, undefined);
    const opus = transcodeToOpus(file, seconds, target);
    const parts = await Promise.all([
        readAll(opus),
        readAll(opus),
        readAll(opus, opus.size - 1000),
        readAll(opus, 2e6, 3e6),
    ]);
    const written = fs.readFileSync(target);
    assert.equal(written.length, opus.size);
    assert.ok(parts[0].equals(written));
    assert.ok(parts[1].equals(written));
    assert.ok(parts[2].equals(written.subarray(-1000)));
    assert.ok(parts[3].equals(written.subarray(2e6, 3e6 + 1)));

    // A speaker can go on in a second transcode.
    const again = transcodeToOpus(file, seconds, `${target}.2`);
    assert.ok((await readAll(again)).equals(written));
    await Promise.all([opus.remove(), again.remove()]);
    assert.equal(fs.existsSync(target), false);
});

test('goes on after a broken connection, but not without the end', { skip }, async (t) => {
    const { file, target } = makeTrack(t, 'a.flac', 30);
    const audio = fs.readFileSync(file);
    const starts = [];
    const server = http.createServer((req, res) => {
        const start = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0);
        starts.push(start);
        res.writeHead(req.headers.range ? 206 : 200, {
            'Accept-Ranges': 'bytes',
            'Content-Length': audio.length - start,
            'Content-Range': `bytes ${start}-${audio.length - 1}/${audio.length}`,
        });
        if (starts.length > 1) res.end(audio.subarray(start));
        else res.write(audio.subarray(0, 1e6), () => setTimeout(() => res.destroy(), 100));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const mended = transcodeToOpus(`http://127.0.0.1:${server.address().port}/`, 30, target);
    await mended.done;
    assert.ok(starts.at(-1) > 0);
    const whole = transcodeToOpus(file, 30, `${target}.2`);
    assert.ok((await readAll(mended)).equals(await readAll(whole)));
    await Promise.all([mended.remove(), whole.remove()]);

    const { file: short, target: other } = makeTrack(t, 'short.flac', 15);
    const cut = transcodeToOpus(short, 30, other);
    await assert.rejects(cut.done, /FFmpeg wrote/);
    await cut.remove();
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
