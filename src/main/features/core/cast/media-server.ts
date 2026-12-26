import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

// The speakers get their audio and covers from this server, never from the music server. That
// way they need no access to it, nor a certificate they trust, and never see its credentials.
export interface MediaServerOptions {
    // Sources can come from the music server, so not every file: address is ours to serve.
    canServeFile: (path: string) => boolean;
    fetch: (url: string, init: RequestInit) => Promise<Response>;
    onError: (message: string, error: unknown) => void;
}

interface Item {
    requested: boolean;
    source: string;
    token: string;
}

const PATH = '/cast/';
const FORWARDED_HEADERS = [
    'accept-ranges',
    'content-length',
    'content-range',
    'content-type',
    'etag',
    'last-modified',
];

export type MediaServer = ReturnType<typeof createMediaServer>;

export function createMediaServer({ canServeFile, fetch, onError }: MediaServerOptions) {
    const bySource = new Map<string, Item>();
    const byToken = new Map<string, Item>();
    let listening: Promise<number> | undefined;
    let port = 0;

    const find = (url: string) => {
        const path = url.replace(/^https?:\/\/[^/]+/, '');
        return path.startsWith(PATH) ? byToken.get(path.slice(PATH.length)) : undefined;
    };

    async function sendFile(source: string, req: http.IncomingMessage, res: http.ServerResponse) {
        const file = fileURLToPath(source);
        if (!canServeFile(file)) {
            res.writeHead(403).end();
            return;
        }
        const { size } = await stat(file);
        const range = parseRange(req.headers.range, size);
        if (range === null) {
            res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
            return;
        }
        const { end, start } = range ?? { end: size - 1, start: 0 };
        res.writeHead(range ? 206 : 200, {
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': 'audio/mpeg',
            ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
        });
        if (req.method === 'HEAD') res.end();
        else await pipeline(createReadStream(file, { end, start }), res);
    }

    async function relay(source: string, req: http.IncomingMessage, res: http.ServerResponse) {
        // Electron's fetch would also open local files.
        if (!/^https?:$/.test(new URL(source).protocol)) {
            res.writeHead(403).end();
            return;
        }
        const abort = new AbortController();
        res.once('close', () => abort.abort());
        // Compressed bytes would not match the length and ranges the speaker works with.
        const headers: Record<string, string> = { 'Accept-Encoding': 'identity' };
        if (req.headers.range) headers.Range = req.headers.range;
        const upstream = await fetch(source, {
            cache: 'no-store',
            headers,
            method: req.method,
            signal: abort.signal,
        });
        if (upstream.status >= 400) {
            onError('The music server refused a file', new Error(`HTTP ${upstream.status}`));
        }
        for (const name of FORWARDED_HEADERS) {
            const value = upstream.headers.get(name);
            if (value) res.setHeader(name, value);
        }
        res.writeHead(upstream.status);
        if (!upstream.body || req.method === 'HEAD') res.end();
        else await pipeline(Readable.fromWeb(upstream.body as never), res);
    }

    const server = http.createServer(async (req, res) => {
        const item = find(req.url ?? '');
        if (!item || (req.method !== 'GET' && req.method !== 'HEAD')) {
            res.writeHead(404).end();
            return;
        }
        item.requested = true;
        res.setHeader('Access-Control-Allow-Origin', '*');
        try {
            await (new URL(item.source).protocol === 'file:' ? sendFile : relay)(
                item.source,
                req,
                res,
            );
        } catch (error) {
            // Speakers close connections all the time, on a seek or once they have enough.
            const { code, name } = error as NodeJS.ErrnoException;
            if (name !== 'AbortError' && code !== 'ERR_STREAM_PREMATURE_CLOSE') {
                onError('Could not pass a file on to the speaker', error);
            }
            if (res.headersSent) res.destroy();
            else res.writeHead(502).end();
        }
    });

    return {
        close: () => server.close(),
        listen: () =>
            (listening ??= new Promise<number>((resolve, reject) => {
                server.once('error', (error) => {
                    listening = undefined;
                    reject(error);
                });
                server.listen(0, '0.0.0.0', () => {
                    port = (server.address() as { port: number }).port;
                    resolve(port);
                });
            })),
        // The source behind one of this server's own URLs.
        sourceOf: (url: string) => find(url)?.source,
        // The address on this server for a source, and whether the speaker has asked for it yet.
        urlFor(source: string, host: string) {
            let item = bySource.get(source);
            if (!item) {
                item = { requested: false, source, token: randomBytes(16).toString('hex') };
                bySource.set(source, item);
                byToken.set(item.token, item);
            }
            return `http://${host}:${port}${PATH}${item.token}`;
        },
        wasRequested: (source: string) => bySource.get(source)?.requested ?? false,
    };
}

// undefined: the whole file, null: outside of the file.
export function parseRange(header: string | undefined, size: number) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
    if (!match || (!match[1] && !match[2])) return undefined;
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    return start > end || start >= size ? null : { end, start };
}
