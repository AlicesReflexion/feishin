// Measures frame pacing of the built app with animated covers on screen.
//   node scripts/bench-flight/index.mjs [scenario...]
import { launch, pacing, sleep } from './app.mjs';

const app = await launch({ state: { librarySync: Boolean(process.env.LIBRARY) } });

const interval = 1000 / 144;

// Something must move for every refresh to be worth drawing
const SPINNER = `(() => { document.getElementById('spinner')?.remove();
    const el = document.createElement('div');
    el.id = 'spinner';
    el.style.cssText = 'position:fixed;top:0;left:0;width:20px;height:20px;background:red;z-index:9999';
    document.body.append(el);
    el.animate({ transform: ['translateX(0)', 'translateX(800px)'] }, { duration: 1000, iterations: Infinity });
})()`;

// Covers on the page in front, with the ones waiting behind it left out
const TILE = `[...document.querySelectorAll('[data-grid-index] a')].find(
    (link) => !link.closest('[inert]') && link.getBoundingClientRect().top > 100)`;

const PLAYING_TILE = `[...document.querySelectorAll('[data-grid-index] a')].find(
    (link) => !link.closest('[inert]') && link.querySelector('[data-playing] > video'))`;

async function click(target) {
    const [x, y] = await app.evaluate(`(() => {
        const box = (${target}).getBoundingClientRect();
        return [box.x + box.width / 2, box.y + box.height / 2];
    })()`);
    await app.click(x, y);
}

// Follows the flying cover from frame to frame, together with the video it carries
const watch = (from, to, hasVideo = true) => `(() => { window.flightLog = [];
    const clicked = (${from}).querySelector('video');
    if (${hasVideo} && !clicked) throw new Error('Nothing to follow');
    let flown;
    const slot = (element) => element && (({ x, y, width, height }) =>
        [x + width / 2, y + height / 2, width].map((n) => Math.round(n * 100) / 100))(element.getBoundingClientRect());
    (function frame() {
        // Those that follow it are behind it, and may still be there when it has landed
        flown ||= [...document.querySelectorAll('[data-flying] [class*="card"]')].at(-1);
        const card = flown?.isConnected ? flown : undefined;
        const video = card?.querySelector('video');
        const cover = ${to};
        window.flightLog.push({ card: slot(card), cover: slot(cover), hidden: cover?.style.visibility === 'hidden',
            page: cover && Number(getComputedStyle(cover.closest('[class*="page-stack"]')).opacity),
            sameVideo: !clicked || (card ? video === clicked : !flown || cover?.querySelector('video') === clicked),
            time: video?.currentTime });
        window.flightFrame = requestAnimationFrame(frame);
    })(); })()`;

const pageCover = (path) =>
    `[...document.querySelectorAll('[data-cover-of^="${path}"]')].find((node) => !node.closest('[inert]'))`;

const PAGE_COVER = pageCover('/library/albums/');

const PAGE_PORTRAIT = pageCover('/library/album-artists/');

async function readFlight() {
    const log = await app.evaluate('cancelAnimationFrame(flightFrame), flightLog');
    const flying = log.filter((entry) => entry.card);
    const [last] = flying.slice(-1);
    if (!last) throw new Error('No cover was flying');
    const end = log[log.indexOf(last) + 1];
    return {
        // Both covers on screen at once
        doubled: flying.filter((entry) => entry.cover && entry.page > 0 && !entry.hidden).length,
        frames: flying.length,
        landedOff: end.cover && last.card.map((n, i) => Math.round((end.cover[i] - n) * 100) / 100),
        lostVideo: log.filter((entry) => !entry.sameVideo).length,
        rewound: flying.filter(
            (entry, i) => entry.time < flying[i - 1]?.time - 0.1 && entry.time > 0.2,
        ).length,
    };
}

const record = async (action, length = 1500) => {
    await app.evaluate(SPINNER);
    const events = await app.trace(async () => {
        await app.evaluate(`performance.mark('A')`);
        await action();
        await sleep(length);
        await app.evaluate(`performance.mark('B')`);
    });
    return pacing(events, 'A', 'B', interval);
};

const scenarios = {
    // Opening a page with covers for the first time, from the click on
    async cold() {
        await app.evaluate(SPINNER);
        const events = await app.trace(async () => {
            await app.evaluate(`performance.mark('A')`);
            await app.goto('/library/albums');
            await sleep(3500);
            await app.evaluate(`performance.mark('B')`);
        });
        const playing = await app.evaluate(
            `document.querySelectorAll('[data-playing] > video').length`,
        );
        return { playing, ...pacing(events, 'A', 'B', interval) };
    },
    // The clicked cover flies to the album page
    async flight() {
        await app.goto('/library/albums');
        const result = { halfRate: 0 };
        for (const round of ['first', 'again', 'third']) {
            await app.until(`document.querySelectorAll('[data-playing] > video').length >= 6`);
            await app.evaluate(
                `void (window.tile = (${PLAYING_TILE}).querySelector('[style*="--album-pose"]'))`,
            );
            await app.evaluate(watch('tile', PAGE_COVER));
            const paced = await record(() => click(PLAYING_TILE), 1600);
            result.halfRate += paced.halfRate;
            result[round] = { late: paced.late, ...(await readFlight()) };
            await app.evaluate(watch(PAGE_COVER, 'tile'));
            const back = await record(() => app.evaluate('history.back()'), 1400);
            result.halfRate += back.halfRate;
            result[`${round} back`] = { late: back.late, ...(await readFlight()) };
            // Forward in the history flies just like the click did
            await app.until(`tile.querySelector('[data-playing] > video')`);
            await app.evaluate(watch('tile', PAGE_COVER));
            const forward = await record(() => app.evaluate('history.forward()'), 1600);
            result.halfRate += forward.halfRate;
            result[`${round} forward`] = { late: forward.late, ...(await readFlight()) };
            await app.evaluate('history.back()');
            await sleep(1400);
        }
        return result;
    },
    // The cover on an album page flies to its place on the page of the artist, and back
    async artist() {
        await app.goto('/library/albums');
        const result = { halfRate: 0 };
        for (const id of ['al-2', 'al-16', 'al-30']) {
            const target = `[...document.querySelectorAll('[data-album-record] a[aria-hidden][href$="/${id}"] [style*="--album-pose"]')]
                .find((node) => !node.closest('[inert]'))`;
            await app.goto(`/library/albums/${id}`);
            await app.until(`(${PAGE_COVER})?.dataset.coverOf === '/library/albums/${id}' &&
                (${PAGE_COVER}).querySelector('[data-playing] > video')`);
            // PageStack draws the page of an artist in advance
            await sleep(2000);
            await app.evaluate(watch(PAGE_COVER, target));
            const link = `[...document.querySelectorAll('header a[href*="/album-artists/"]')].find((node) => !node.closest('[inert]'))`;
            const { halfRate, late } = await record(() => click(link), 1600);
            result.halfRate += halfRate;
            result[id] = { late, ...(await readFlight()) };
            await app.evaluate(watch(target, PAGE_COVER));
            const back = await record(() => app.evaluate('history.back()'), 1400);
            result.halfRate += back.halfRate;
            result[`${id} back`] = { late: back.late, ...(await readFlight()) };
        }
        await app.goto('/library/albums');
        await sleep(1500);
        return result;
    },
    // The portrait of an artist flies from the grid to their page, and back
    async portrait() {
        await app.goto('/library/album-artists');
        const result = { halfRate: 0 };
        for (const id of ['ar-1', 'ar-6', 'ar-10']) {
            const target = `[...document.querySelectorAll('a[href$="/${id}"] [data-portrait]')]
                .find((node) => !node.closest('[inert]'))`;
            await app.until(`(${target})?.querySelector('img')`);
            // PageStack draws the page of an artist in advance
            await sleep(2000);
            await app.evaluate(watch(target, PAGE_PORTRAIT, false));
            const forth = await record(() => click(target), 1600);
            result.halfRate += forth.halfRate;
            result[id] = { late: forth.late, ...(await readFlight()) };
            await app.evaluate(watch(PAGE_PORTRAIT, target, false));
            const back = await record(() => app.evaluate('history.back()'), 1400);
            result.halfRate += back.halfRate;
            result[`${id} back`] = { late: back.late, ...(await readFlight()) };
        }
        return result;
    },
    // Many flights there and back, from the click until 300 ms after landing. The times of late
    // frames count from takeoff.
    // ROUNDS=25 LATENCY=0 HELD=80 node scripts/bench-flight/index.mjs gate
    async gate() {
        await app.goto('/library/albums');
        await app.evaluate(`new MutationObserver((changes) => {
            if (changes.some(({ type }) => type === 'attributes')) performance.mark('takeoff');
            else if (changes.some(({ removedNodes: [node] }) => node?.dataset?.flying !== undefined))
                setTimeout(() => performance.mark('rest'), 300);
        }).observe(document.querySelector('[data-page]').parentElement,
            { attributeFilter: ['data-flying'], childList: true, subtree: true }), 1`);
        // Heard on the window first, before the app does anything about it
        await app.evaluate(`['click', 'popstate'].forEach((type) =>
            window.addEventListener(type, () => performance.mark('input'), true))`);
        const result = { back: [], doubled: 0, forth: [], halfRate: 0, lostVideo: 0, off: 0 };
        const fly = async (list, action) => {
            await app.evaluate(SPINNER);
            await app.evaluate('performance.clearMarks()');
            const events = await app.trace(async () => {
                await action();
                await app.until(`performance.getEntriesByName('rest').length`);
            });
            const { halfRate, late } = pacing(events, 'input', 'rest', interval, 'takeoff');
            const { doubled, landedOff, lostVideo } = await readFlight();
            list.push(late);
            result.halfRate += halfRate;
            result.doubled += doubled;
            result.lostVideo += lostVideo;
            result.off = Math.max(result.off, ...landedOff.map(Math.abs));
        };
        for (let round = 0; round < Number(process.env.ROUNDS ?? 25); round++) {
            await app.until(`document.querySelectorAll('[data-playing] > video').length >= 6`);
            await app.evaluate(
                `void (window.tile = (${PLAYING_TILE}).querySelector('[style*="--album-pose"]'))`,
            );
            const [x, y] = await app.evaluate(
                `(({ x, y, width, height }) => [x + width / 2, y + height / 2])(tile.getBoundingClientRect())`,
            );
            app.server.latency = Number(process.env.LATENCY ?? 0);
            await app.mouse('mouseMoved', x, y);
            await sleep(300);
            // The grid may just have passed the tile's turn on to another cover
            await app.until(`tile.querySelector('[data-playing] > video')`);
            await app.evaluate(watch('tile', PAGE_COVER));
            await fly(result.forth, () => app.click(x, y, 0, Number(process.env.HELD ?? 80)));
            await app.evaluate(watch(PAGE_COVER, 'tile'));
            await fly(result.back, () => app.evaluate('history.back()'));
            app.server.latency = 0;
        }
        const count = (list) => ({
            clean: list.filter((late) => !late.length).length,
            late: list.map((late, i) => [i, ...late]).filter(({ length }) => length > 1),
            of: list.length,
        });
        return { ...result, back: count(result.back), forth: count(result.forth) };
    },
    async grid() {
        await app.goto('/library/albums');
        await app.until(`document.querySelectorAll('[data-playing] > video').length >= 6`);
        await app.evaluate(SPINNER);
        const events = await app.trace(async () => {
            await app.evaluate(`performance.mark('A')`);
            await sleep(3000);
            await app.evaluate(`performance.mark('B')`);
        });
        return pacing(events, 'A', 'B', interval);
    },
    // Between the main views from the sidebar, where whole pages move, the first time and again
    async pane() {
        const link = (name) =>
            `[...document.querySelectorAll('#left-sidebar nav a')].find((link) => link.textContent === '${name}')`;
        await app.until(link('Home'));
        const result = { halfRate: 0 };
        for (const round of ['first', 'again']) {
            result[round] = {};
            for (const name of ['Albums', 'Artists', 'Compilations', 'Home']) {
                const { halfRate, late } = await record(() => click(link(name)), 1200);
                result.halfRate += halfRate;
                result[round][name] = late;
            }
        }
        return result;
    },
    // From the grid to an album and back, the first time and again
    async navigate() {
        await app.goto('/library/albums');
        await app.until(`document.querySelectorAll('[data-playing] > video').length >= 6`);
        const result = { halfRate: 0 };
        for (const round of ['first', 'again']) {
            const forward = await record(() => click(TILE));
            const back = await record(() => app.evaluate('history.back()'));
            result.halfRate += forward.halfRate + back.halfRate;
            result[round] = { back: back.late, forward: forward.late };
        }
        return result;
    },
};

try {
    const wanted = process.argv.slice(2);
    for (const name of wanted.length ? wanted : Object.keys(scenarios)) {
        const result = await scenarios[name]();
        console.log(name, JSON.stringify(result));
        if (result.halfRate) process.exitCode = 1;
    }
    if (app.errors.length) {
        console.log('Page errors:', app.errors);
        process.exitCode = 1;
    }
} finally {
    await app.close();
}
