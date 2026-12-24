// A small fake OpenSubsonic server with a deterministic library, so runs are repeatable and
// nobody's real server or credentials are involved.
import http from 'node:http';
import zlib from 'node:zlib';
import { WebSocketServer } from 'ws';

const ARTISTS = 12;
const ALBUMS_PER_ARTIST = 14;
const TRACKS = 12;

const NAMES = [
    'The Now Now',
    'Plastic Beach',
    'Go Plastic',
    'My Love Is a Bulldozer',
    'Eulogy for Evolution',
    'Sleep',
    'For Now I Am Winter',
    'Orchestral Tape Studies',
];

const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
};

const images = new Map();
function cover(seed, size) {
    const key = `${seed}:${size}`;
    if (images.has(key)) return images.get(key);
    const rows = Buffer.alloc((size * 3 + 1) * size);
    let at = 0;
    for (let y = 0; y < size; y++) {
        rows[at++] = 0;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const v = y / size;
            const ring = Math.sin(Math.hypot(u - 0.5, v - 0.4) * (14 + (seed % 9)) * 2);
            rows[at++] = 90 + 80 * Math.sin(seed + u * 3) + 40 * ring;
            rows[at++] = 90 + 80 * Math.sin(seed * 2.1 + v * 3) + 40 * ring;
            rows[at++] = 100 + 80 * Math.sin(seed * 3.7 + u * v * 4);
        }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(size, 0);
    header.writeUInt32BE(size, 4);
    header[8] = 8;
    header[9] = 2;
    const png = Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', header),
        chunk('IDAT', zlib.deflateSync(rows, { level: 1 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
    images.set(key, png);
    return png;
}

const artist = (a) => ({
    albumCount: ALBUMS_PER_ARTIST,
    coverArt: `ar-${a}`,
    id: `ar-${a}`,
    name: `Artist ${a}`,
});

function album(n, withSongs) {
    const a = Math.floor(n / ALBUMS_PER_ARTIST);
    const who = { id: `ar-${a}`, name: `Artist ${a}` };
    const name = `${NAMES[n % NAMES.length]} ${n}`;
    const base = {
        // Every other cover is a video, so more play at once than the app allows
        ...(n % 2 === 0 && {
            animatedCoverArt: [
                {
                    aspectRatio: '1:1',
                    contentType: 'video/mp4',
                    height: 1200,
                    id: `an-${n}`,
                    width: 1200,
                },
            ],
        }),
        artist: who.name,
        artistId: who.id,
        artists: [who],
        coverArt: `al-${n}`,
        created: new Date(Date.UTC(2026, 0, 1) - n * 864e5).toISOString(),
        duration: TRACKS * 215,
        genres: [{ name: 'Electronic' }],
        id: `al-${n}`,
        name,
        // The artist page lists these by name only
        releaseTypes: n % 14 === 4 ? ['Album', 'Live'] : ['Album'],
        songCount: TRACKS,
        title: name,
        year: 1995 + (n % 30),
    };
    if (!withSongs) return base;
    return {
        ...base,
        song: Array.from({ length: TRACKS }, (_, i) => ({
            album: name,
            albumArtists: [who],
            albumId: base.id,
            artist: who.name,
            artistId: who.id,
            artists: [who],
            contentType: 'audio/flac',
            coverArt: base.coverArt,
            created: base.created,
            discNumber: 1,
            duration: 180 + i * 7,
            id: `so-${n}-${i}`,
            isDir: false,
            path: `${name}/${i}.flac`,
            size: 1000,
            suffix: 'flac',
            title: `Track number ${i + 1} of ${name}`,
            track: i + 1,
            type: 'music',
            year: base.year,
        })),
    };
}

const TOTAL = ARTISTS * ALBUMS_PER_ARTIST;
const range = (n, f) => Array.from({ length: Math.max(0, n) }, (_, i) => f(i));

// The same library as the librarySync extension sends it
const columns = (rows) =>
    Object.fromEntries(Object.keys(rows[0]).map((name) => [name, rows.map((row) => row[name])]));
const libraryFile = (state) => {
    const albums = range(state.albums, (n) => album(n, true)).filter(
        ({ id }) => !state.missing.has(id),
    );
    const time = (iso) => new Date(iso).getTime();
    const none = { id: [] };
    return {
        musicFolders: ['Music'],
        revision: '1',
        tables: {
            albums: columns(
                albums.map((a) => ({
                    animatedCoverArt:
                        a.animatedCoverArt && a.id.slice(3) % state.videoEvery === 0
                            ? a.animatedCoverArt[0].id
                            : null,
                    artists: [a.artistId],
                    coverArt: state.artless.has(a.id) ? null : a.coverArt,
                    created: time(a.created),
                    discTitles: [],
                    duration: a.duration,
                    genres: ['Electronic'],
                    id: a.id,
                    lastFmGenres: null,
                    musicFolder: 0,
                    name: a.name,
                    nameLatin: null,
                    path: a.name,
                    recordLabels: [],
                    releaseTypes: a.releaseTypes,
                    songCount: a.songCount,
                    version: null,
                    year: a.year,
                })),
            ),
            artists: columns(
                range(Math.ceil(state.albums / ALBUMS_PER_ARTIST), (a) => ({
                    ...artist(a),
                    nameLatin: null,
                    roles: ['albumartist', 'artist'],
                    sortName: null,
                    sortNameLatin: null,
                })),
            ),
            genres: columns([
                { albumCount: albums.length, id: 'g-1', name: 'Electronic', songCount: 0 },
            ]),
            songs: columns(
                albums.flatMap(({ song }) =>
                    song.map((s) => ({
                        albumGain: null,
                        albumId: s.albumId,
                        albumPeak: null,
                        artists: [s.artistId],
                        bitRate: 900,
                        contentType: s.contentType,
                        contributors: [],
                        created: time(s.created),
                        discNumber: 1,
                        duration: s.duration,
                        filename: `${s.track}.flac`,
                        genres: [],
                        id: s.id,
                        ownCoverArt: false,
                        size: s.size,
                        title: s.title,
                        titleLatin: null,
                        track: s.track,
                        trackGain: null,
                        trackPeak: null,
                        year: s.year,
                    })),
                ),
            ),
            userAlbums: none,
            userArtists: none,
            userSongs: none,
        },
        version: 1,
    };
};

const routes = {
    getAlbum: (q, state) => {
        const n = Number(q.get('id').slice(3));
        if (n < state.albums && !state.missing.has(q.get('id'))) return { album: album(n, true) };
        return { error: { code: 70, message: 'Album not found' }, status: 'failed' };
    },
    getAlbumInfo2: () => ({
        albumInfo: {
            notes: 'A studio album recorded on the road, released in June and followed by a long tour. '.repeat(
                5,
            ),
        },
    }),
    getAlbumList2: (q, state) => {
        const offset = Number(q.get('offset') ?? 0);
        const size = Number(q.get('size') ?? 10);
        return {
            albumList2: {
                album: range(Math.min(size, state.albums - offset), (i) => album(offset + i)),
            },
        };
    },
    getArtist: (q) => {
        const a = Number(q.get('id').slice(3));
        return {
            artist: {
                ...artist(a),
                album: range(ALBUMS_PER_ARTIST, (i) => album(a * ALBUMS_PER_ARTIST + i)),
            },
        };
    },
    getArtistInfo2: () => ({ artistInfo2: { biography: 'An electronic act.' } }),
    getArtists: () => ({ artists: { index: [{ artist: range(ARTISTS, artist), name: 'A' }] } }),
    getOpenSubsonicExtensions: (q, state) => ({
        openSubsonicExtensions: state.librarySync ? [{ name: 'librarySync', versions: [1] }] : [],
    }),
    getScanStatus: () => ({ scanStatus: { count: TOTAL, scanning: false } }),
    getStarred2: () => ({
        starred2: { album: range(30, (i) => album(i * 3)), artist: [], song: [] },
    }),
    getUser: () => ({ user: { adminRole: false, username: 'bench' } }),
};

// `state` can be changed between runs: latency in ms, `failing` image ids, `stalled` image ids,
// `missing` album ids, `artless` albums (no image at all), `down` for a server that only answers
// with errors, `albums` in the list and how many of them there are per video (`videoEvery`).
// `librarySync` turns on that extension, and `sockets` are its open connections.
// For a small server: `renderMs` to resize a cover the first time it is asked for in that size, on
// one of its `cores` and even if nobody waits for it anymore, and `lookupMs` to get the notes of an
// album from elsewhere the first time, one after the other.
export async function startMockServer() {
    const state = {
        albums: TOTAL,
        artless: new Set(),
        cores: 4,
        down: false,
        failing: new Set(),
        latency: 0,
        librarySync: false,
        lookedUp: new Map(),
        lookupMs: 0,
        missing: new Set(),
        rendered: new Map(),
        renderMs: 0,
        requests: [],
        sockets: new Set(),
        stalled: new Set(),
        video: null,
        videoEvery: 2,
    };
    let busy = 0;
    let lookups = Promise.resolve();
    const queue = [];
    const work = async (ms) => {
        if (busy >= state.cores) await new Promise((resolve) => queue.push(resolve));
        else busy++;
        await new Promise((resolve) => setTimeout(resolve, ms));
        if (queue.length) queue.shift()();
        else busy--;
    };
    const render = (key) => {
        if (!state.rendered.has(key)) state.rendered.set(key, work(state.renderMs));
        return state.rendered.get(key);
    };
    const server = http.createServer(async (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        const method = url.pathname.split('/').pop().replace('.view', '');
        const id = url.searchParams.get('id');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', '*');
        res.setHeader('Access-Control-Expose-Headers', 'X-Total-Count');
        if (req.method === 'OPTIONS') return res.end();
        state.requests.push([Date.now(), method, id, Object.fromEntries(url.searchParams)]);
        if (state.latency) await new Promise((resolve) => setTimeout(resolve, state.latency));

        if (method === 'getCoverArt') {
            if (state.stalled.has(id)) return undefined;
            if (state.failing.has(id)) {
                res.statusCode = 404;
                return res.end();
            }
            const size = Math.min(1200, Number(url.searchParams.get('size')) || 1200);
            if (state.renderMs) await render(`${id}:${size}`);
            res.setHeader('Content-Type', 'image/png');
            res.setHeader('Cache-Control', 'max-age=31536000');
            const seed = Number(id.slice(3)) % 200;
            return res.end(cover(seed + (id.startsWith('ar') ? 500 : 0), size));
        }
        if (method === 'getAnimatedCoverArt') {
            const file = state.video;
            const [, from, to] = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '') ?? [];
            const start = Number(from ?? 0);
            const end = to ? Number(to) : file.length - 1;
            res.setHeader('Content-Type', 'video/mp4');
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Cache-Control', 'max-age=31536000');
            if (from !== undefined) {
                res.statusCode = 206;
                res.setHeader('Content-Range', `bytes ${start}-${end}/${file.length}`);
            }
            res.setHeader('Content-Length', end - start + 1);
            return res.end(file.subarray(start, end + 1));
        }
        if (state.down) {
            res.statusCode = 503;
            return res.end();
        }
        if (/^getAlbum(Info2)?$/.test(method) && state.lookupMs) {
            if (!state.lookedUp.has(id)) {
                lookups = lookups.then(
                    () => new Promise((resolve) => setTimeout(resolve, state.lookupMs).unref()),
                );
                state.lookedUp.set(id, lookups);
            }
            // An album itself is sent right away
            if (method === 'getAlbumInfo2') await state.lookedUp.get(id);
        }
        if (method === 'getLibrary' && state.librarySync) {
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Content-Encoding', 'gzip');
            return res.end(zlib.gzipSync(JSON.stringify(libraryFile(state)), { level: 1 }));
        }
        if (state.renderMs) await work(20);
        const body = routes[method]?.(url.searchParams, state) ?? {};
        if (method === 'getAlbumList2') res.setHeader('X-Total-Count', state.albums);
        res.setHeader('Content-Type', 'application/json');
        return res.end(
            JSON.stringify(
                {
                    'subsonic-response': {
                        openSubsonic: true,
                        serverVersion: '1',
                        status: 'ok',
                        type: 'bench',
                        version: '1.16.1',
                        ...body,
                    },
                },
                (key, value) => {
                    if (key === 'coverArt' && state.artless.has(value)) return undefined;
                    if (key === 'animatedCoverArt' && value[0].id.slice(3) % state.videoEvery)
                        return undefined;
                    return value;
                },
            ),
        );
    });
    const socketServer = new WebSocketServer({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
        if (!state.librarySync || state.down) return socket.destroy();
        return socketServer.handleUpgrade(req, socket, head, (client) => {
            state.sockets.add(client);
            client.on('close', () => state.sockets.delete(client));
            client.on('message', async (data) => {
                const message = JSON.parse(data);
                state.requests.push([Date.now(), `socket ${message.type}`, message.item, message]);
                if (state.latency) {
                    await new Promise((resolve) => setTimeout(resolve, state.latency));
                }
                // Remembers nobody's stars, but confirms them
                client.send(
                    JSON.stringify(
                        message.type === 'subscribe'
                            ? { more: false, revision: message.since, type: 'changes' }
                            : { id: message.id, type: 'done' },
                    ),
                );
            });
        });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const close = () => {
        for (const client of state.sockets) client.terminate();
        server.close();
    };
    return { close, state, url: `http://127.0.0.1:${server.address().port}` };
}
