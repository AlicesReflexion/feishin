import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import { createMediaServer, parseRange } from '../src/main/features/core/cast/media-server.ts';

const audio = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251));

async function start(t, handler, options) {
    const seen = [];
    const upstream = http.createServer((req, res) => {
        seen.push({ method: req.method, range: req.headers.range, url: req.url });
        handler(req, res);
    });
    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const errors = [];
    const server = createMediaServer({
        canServeFile: (file) => file.endsWith('a b.mp3'),
        fetch,
        onError: (message) => errors.push(message),
        ...options,
    });
    await server.listen();
    t.after(() => {
        server.close();
        upstream.close();
        upstream.closeAllConnections();
    });
    const source = `http://127.0.0.1:${upstream.address().port}/rest/stream.view?id=1&p=secret`;
    return { errors, seen, server, source, url: server.urlFor(source, '127.0.0.1') };
}

const serveRanges = (req, res) => {
    const range = parseRange(req.headers.range, audio.length);
    const { end, start } = range ?? { end: audio.length - 1, start: 0 };
    res.writeHead(range ? 206 : 200, {
        'Content-Length': end - start + 1,
        'Content-Type': 'audio/flac',
        ...(range && { 'Content-Range': `bytes ${start}-${end}/${audio.length}` }),
    });
    res.end(req.method === 'HEAD' ? undefined : audio.subarray(start, end + 1));
};

test('relays a track without giving away where it is', async (t) => {
    const { seen, server, source, url } = await start(t, serveRanges);

    assert.doesNotMatch(url, /secret/);
    assert.equal(server.urlFor(source, '127.0.0.1'), url);
    assert.equal(server.sourceOf(url), source);
    assert.equal(server.wasRequested(source), false);

    const res = await fetch(url);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'audio/flac');
    assert.equal(res.headers.get('content-length'), '1000');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), audio);
    assert.equal(server.wasRequested(source), true);
    assert.equal(seen.length, 1);
});

test('passes ranges and HEAD on, so the speaker can seek', async (t) => {
    const { seen, url } = await start(t, serveRanges);

    const res = await fetch(url, { headers: { Range: 'bytes=100-' } });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-range'), 'bytes 100-999/1000');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), audio.subarray(100));

    const head = await fetch(url, { method: 'HEAD' });
    assert.equal(head.headers.get('content-length'), '1000');
    assert.deepEqual(
        seen.map(({ method, range }) => [method, range]),
        [
            ['GET', 'bytes=100-'],
            ['HEAD', undefined],
        ],
    );
});

test('serves nothing but the files it was given', async (t) => {
    const { seen, url } = await start(t, serveRanges);
    const { origin } = new URL(url);

    for (const path of ['/', '/cast/', '/cast/unknown', '/etc/passwd']) {
        assert.equal((await fetch(origin + path)).status, 404);
    }
    assert.equal((await fetch(url, { method: 'POST' })).status, 404);
    assert.equal(seen.length, 0);
});

test('reports a refused and an unreachable source', async (t) => {
    const refused = await start(t, (_req, res) => res.writeHead(401).end());
    assert.equal((await fetch(refused.url)).status, 401);
    assert.equal(refused.errors.length, 1);

    const gone = refused.server.urlFor('http://127.0.0.1:1/', '127.0.0.1');
    assert.equal((await fetch(gone)).status, 502);
    assert.equal(refused.errors.length, 2);
});

test('stops loading a track the speaker is done with', async (t) => {
    let closed;
    const upstreamClosed = new Promise((resolve) => (closed = resolve));
    const { errors, url } = await start(t, (_req, res) => {
        res.once('close', closed);
        res.writeHead(200, { 'Content-Length': 1e9 });
        res.write(audio);
    });
    const abort = new AbortController();
    const res = await fetch(url, { signal: abort.signal });
    await res.body.getReader().read();
    abort.abort();
    await upstreamClosed;
    assert.deepEqual(errors, []);
});

test('serves local files with ranges', async (t) => {
    const { server } = await start(t, serveRanges);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-cast-'));
    t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
    const file = path.join(dir, 'a b.mp3');
    fs.writeFileSync(file, audio);
    const url = server.urlFor(pathToFileURL(file).href, '127.0.0.1');

    assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), audio);
    const part = await fetch(url, { headers: { Range: 'bytes=990-2000' } });
    assert.equal(part.headers.get('content-range'), 'bytes 990-999/1000');
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), audio.subarray(990));
    assert.equal((await fetch(url, { headers: { Range: 'bytes=1000-' } })).status, 416);

    const other = path.join(dir, 'private.txt');
    fs.writeFileSync(other, 'secret');
    const refused = await fetch(server.urlFor(pathToFileURL(other).href, '127.0.0.1'));
    assert.equal(refused.status, 403);
    const upperCase = pathToFileURL(other).href.replace('file:', 'FILE:');
    assert.equal((await fetch(server.urlFor(upperCase, '127.0.0.1'))).status, 403);
    assert.equal((await fetch(server.urlFor('data:,secret', '127.0.0.1'))).status, 403);
});

// Stands in for FFmpeg, and reads the original like FFmpeg does.
function fakeTranscoder(seconds = 10) {
    const opus = Buffer.from(Array.from({ length: 500 }, (_, i) => (i * 7) % 256));
    const files = [];
    return {
        files,
        options: {
            probe: async (url) => ({ original: await (await fetch(url)).arrayBuffer(), seconds }),
            transcode(url) {
                let fail;
                const done = new Promise((_, reject) => (fail = reject));
                const file = {
                    done,
                    fail,
                    async *read(start, end) {
                        yield opus.subarray(start, end + 1);
                    },
                    remove: async () => void (file.removed = true),
                    removed: false,
                    size: opus.length,
                    url,
                };
                files.push(file);
                return file;
            },
        },
        opus,
    };
}

test('transcodes what the speaker cannot play, once', async (t) => {
    const { files, options, opus } = fakeTranscoder();
    const { server, source, url } = await start(t, serveRanges, options);

    assert.equal(await server.prepare(source), 'audio/webm; codecs=opus');
    assert.equal(await server.prepare(source), 'audio/webm; codecs=opus');
    assert.equal(server.wasRequested(source), false, 'FFmpeg is not the speaker');

    const res = await fetch(url, { headers: { Range: 'bytes=10-' } });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-type'), 'audio/webm; codecs=opus');
    assert.equal(res.headers.get('content-range'), 'bytes 10-499/500');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), opus.subarray(10));
    assert.equal(files.length, 1);
    assert.deepEqual(Buffer.from(await (await fetch(files[0].url)).arrayBuffer()), audio);
});

test('passes on what the speaker can play, or what nobody knows the length of', async (t) => {
    const { files, options } = fakeTranscoder(0);
    const { server, source, url } = await start(t, serveRanges, options);
    assert.equal(await server.prepare(source), undefined);
    assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), audio);

    const flac = await start(t, serveRanges, {
        ...options,
        probe: async () => ({ contentType: 'audio/flac', seconds: 10 }),
    });
    assert.equal(await flac.server.prepare(flac.source), 'audio/flac');
    assert.deepEqual(Buffer.from(await (await fetch(flac.url)).arrayBuffer()), audio);
    assert.equal(files.length, 0);
});

test('plays the original without FFmpeg', async (t) => {
    const { errors, server, source, url } = await start(t, serveRanges, {
        probe: async () => {
            throw Object.assign(new Error('spawn ffprobe ENOENT'), { code: 'ENOENT' });
        },
    });
    assert.equal(await server.prepare(source), undefined);
    assert.equal(server.isFfmpegMissing(), true);
    assert.equal(errors.length, 1);
    assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), audio);
});

test('removes old transcodes and tries a failed one again', async (t) => {
    const { files, options } = fakeTranscoder();
    const { errors, server, source, url } = await start(t, serveRanges, options);
    const next = `${source}&next`;
    await server.prepare(source);
    await server.prepare(next);
    assert.equal(files.length, 0, 'waits for the speaker');
    await fetch(url);
    await fetch(server.urlFor(next, '127.0.0.1'));

    server.keepOnly([next, '']);
    assert.deepEqual(
        files.map(({ removed }) => removed),
        [true, false],
    );
    files[0].fail(new Error('Stopped'));

    assert.equal((await fetch(url)).status, 200);
    assert.equal(files.length, 3);
    assert.deepEqual(errors, []);

    files[2].fail(new Error('broken'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(errors.length, 1);
    assert.equal(files[2].removed, true);
    assert.equal((await fetch(url)).status, 200);
    assert.equal(files.length, 4);
});

test('reads byte ranges', () => {
    assert.equal(parseRange(undefined, 10), undefined);
    assert.equal(parseRange('bytes=-', 10), undefined);
    assert.deepEqual(parseRange('bytes=0-', 10), { end: 9, start: 0 });
    assert.deepEqual(parseRange('bytes=2-4', 10), { end: 4, start: 2 });
    assert.deepEqual(parseRange('bytes=-3', 10), { end: 9, start: 7 });
    assert.equal(parseRange('bytes=10-', 10), null);
});
