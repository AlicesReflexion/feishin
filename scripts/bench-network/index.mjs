// Counts what the built app asks of the server while someone scrolls fast through the albums, and
// times how soon the covers they stop at and the album they open are there.
//   node scripts/bench-network/index.mjs
// The mock server stands in for a small computer: it resizes four covers at a time and finishes
// each one it has started, and it gets the notes of an album from elsewhere, one at a time.
// RENDER_MS and LOOKUP_MS set how long that takes. BENCH_ACCOUNT is the JSON of an account on a
// real server to use instead. With LIBRARY=1 the mock server sends its whole library.

import { launch, sleep } from '../bench-flight/app.mjs';

const {
    BENCH_ACCOUNT,
    BENCH_STORAGE,
    LIBRARY,
    LOOKUP_MS = 1000,
    NOTCHES = 50,
    RENDER_MS = 250,
    SHOW,
} = process.env;

const app = await launch({
    account: BENCH_ACCOUNT && JSON.parse(BENCH_ACCOUNT),
    state: { albums: 4000, librarySync: Boolean(LIBRARY) },
    storage: BENCH_STORAGE ? JSON.parse(BENCH_STORAGE) : undefined,
});
Object.assign(app.server, {
    lookupMs: Number(LOOKUP_MS),
    renderMs: Number(RENDER_MS),
    videoEvery: 12,
});

const requests = new Map();
await app.page.send('Network.enable');
app.page.on('Network.requestWillBeSent', ({ request, requestId, timestamp }) => {
    const method = /\/rest\/(\w+)/.exec(request.url)?.[1];
    if (!method) return;
    const query = new URLSearchParams(request.postData || request.url.split('?')[1]);
    requests.set(requestId, { asked: timestamp, id: query.get('id'), method });
});
const note = (key) => (event) => {
    const request = requests.get(event.requestId);
    if (!request) return;
    request[key] = event.timestamp;
    if (event.encodedDataLength) request.bytes = event.encodedDataLength;
    if (event.response) {
        request.cached ||= event.response.fromDiskCache || event.response.fromPrefetchCache;
        // From when it left the queue for a free connection
        request.sent = event.response.timing?.requestTime;
        request.waited = event.response.timing && event.response.timing.sendStart / 1000;
    }
};
app.page.on('Network.requestServedFromCache', ({ requestId }) => {
    const request = requests.get(requestId);
    if (request) request.cached = true;
});
app.page.on('Network.responseReceived', note('answered'));
app.page.on('Network.loadingFinished', note('done'));
app.page.on('Network.loadingFailed', (event) => {
    note('failed')(event);
    const request = requests.get(event.requestId);
    if (request) request.canceled = event.canceled;
});

const ms = (seconds) => Math.round(seconds * 1000);
const counts = (list) => {
    const result = {};
    for (const { method } of list) result[method] = (result[method] ?? 0) + 1;
    return result;
};
const fromServer = () => [...requests.values()].filter(({ cached }) => !cached);
// Cancelled before an answer. The server may have worked on these or never seen them.
const isUnsure = ({ canceled, sent }) => canceled && !sent;

// Covers on screen that are still on their way. One that failed or does not exist has neither an
// image nor a place in line.
const MISSING = `[...document.querySelectorAll('[data-page]:not([inert]) [data-grid-index]')].filter((tile) => {
    const { bottom, top } = (tile.querySelector('[style*="--album-pose"]') ?? tile).getBoundingClientRect();
    const list = tile.closest('[data-overlayscrollbars-viewport]').getBoundingClientRect();
    if (bottom <= list.top + 1 || top >= list.bottom - 1) return false;
    const image = tile.querySelector('img');
    return !tile.querySelector('a') || !!tile.querySelector('[data-waiting-for]') || (image && !image.complete);
}).length`;
const TILE = `[...document.querySelectorAll('[data-page]:not([inert]) [data-grid-index] a')].find(
    (link) => { const { bottom, top } = link.getBoundingClientRect(); return top > 100 && bottom < innerHeight; })`;
// Its image is ready, even if a flight still hides it, or the news that there is none
const COVER = `[...document.querySelectorAll('[data-page]:not([inert]) [data-album-cover]')].some(
    (cover) => cover.querySelector('img')?.complete ?? !!cover.querySelector('svg'))`;
const TRACKS = `document.querySelector('[data-page]:not([inert]) [data-album-cover]') &&
    document.querySelector('[data-page]:not([inert]) [class*="songs"] button')`;

try {
    let start = Date.now();
    await app.goto('/library/albums');
    await app.until(`document.querySelector('[data-grid-index] a') && !${MISSING}`, 20000);
    const result = { firstScreen: Date.now() - start };
    // Leave the end of the first screen out of the scroll
    await sleep(1000);
    requests.clear();
    app.server.rendered.clear();
    app.server.requests.length = 0;

    start = Date.now();
    const [x, y] = [1300, 700];
    await app.mouse('mouseMoved', x, y);
    for (let i = 0; i < Number(NOTCHES); i++) {
        await app.mouse('mouseWheel', x, y, { deltaX: 0, deltaY: 700 });
        await sleep(60);
    }
    result.scrolled = await app.evaluate(
        `Math.round(document.querySelector('[data-page]:not([inert]) [data-grid-index]').closest('[data-overlayscrollbars-viewport]').scrollTop)`,
    );
    result.scrollMs = Date.now() - start;
    result.whileScrolling = counts(fromServer());
    start = Date.now();
    // Someone who has found what they were after clicks it right away
    await sleep(150);
    await app.until(TILE, 30000);
    result.stopToTiles = Date.now() - start;
    const [tileX, tileY] = await app.evaluate(
        `(({ x, y, width, height }) => [x + width / 2, y + height / 2])((${TILE}).getBoundingClientRect())`,
    );
    const pressed = Date.now();
    await app.click(tileX, tileY, 0, 70);
    await Promise.all(
        Object.entries({ clickToCover: COVER, clickToTracks: TRACKS }).map(
            async ([name, there]) => {
                await app.until(there, 30000);
                result[name] = Date.now() - pressed;
            },
        ),
    );
    // Not in the middle of the flight, which would only turn around
    await app.until(`!document.querySelector('[data-flying]')`);
    start = Date.now();
    await app.evaluate('history.back()');
    await app.until(`!document.querySelector('[data-flying]') && ${TILE} && !${MISSING}`, 30000);
    result.backToCovers = Date.now() - start;
    await sleep(1500);

    const all = fromServer();
    result.total = counts(all);
    result.cancelledEarly = counts(all.filter(isUnsure));
    result.failed = counts(all.filter(({ canceled, failed }) => failed && !canceled));
    result.megabytes = Number(
        (all.reduce((sum, { bytes = 0 }) => sum + bytes, 0) / 1e6).toFixed(1),
    );
    if (!BENCH_ACCOUNT) {
        result.seenByServer = counts(app.server.requests.map(([, method]) => ({ method })));
        result.renderedByServer = app.server.rendered.size;
    }
    const json = all.filter(({ answered, method }) => answered && !/CoverArt/.test(method));
    // Time spent waiting for one of the six connections, and until the answer
    result.slowestApi = json
        .map(({ answered, asked, method }) => [ms(answered - asked), method])
        .sort(([a], [b]) => b - a)
        .slice(0, 5);
    if (SHOW)
        for (const r of all)
            console.log(
                r.method,
                r.id ?? '',
                ms(r.asked - all[0].asked),
                r.done ? ms(r.done - r.asked) : 'unfinished',
                r.bytes,
            );
    console.log(JSON.stringify(result, null, 1));
    if (app.errors.length) console.log('Page errors:', app.errors);
} finally {
    await app.close();
}
