// Measures frame pacing of the built app with animated covers on screen.
//   node scripts/bench-flight/index.mjs [scenario...]
import { launch, pacing, sleep } from './app.mjs';

const app = await launch();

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

async function click(target) {
    const [x, y] = await app.evaluate(`(() => {
        const box = (${target}).getBoundingClientRect();
        return [box.x + box.width / 2, box.y + box.height / 2];
    })()`);
    await app.click(x, y);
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
