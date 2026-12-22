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

const scenarios = {
    // Covers starting one after another on a page that was just opened
    async cold() {
        await app.goto('/library/genres');
        await sleep(6000);
        const events = await app.trace(async () => {
            await app.goto('/library/albums');
            await app.until(`document.querySelector('[data-grid-index] video[src]')`);
            await app.evaluate(SPINNER);
            await app.evaluate(`performance.mark('A')`);
            await sleep(3500);
            await app.evaluate(`performance.mark('B')`);
        });
        const playing = await app.evaluate(
            `document.querySelectorAll('video[data-playing]').length`,
        );
        return { playing, ...pacing(events, 'A', 'B', interval) };
    },
    async grid() {
        await app.until(`document.querySelectorAll('video[data-playing]').length >= 6`);
        await app.evaluate(SPINNER);
        const events = await app.trace(async () => {
            await app.evaluate(`performance.mark('A')`);
            await sleep(3000);
            await app.evaluate(`performance.mark('B')`);
        });
        return pacing(events, 'A', 'B', interval);
    },
};

try {
    await app.goto('/library/albums');
    await app.until(`document.querySelectorAll('[data-grid-index] img').length > 8`);
    const wanted = process.argv.slice(2);
    for (const name of wanted.length ? wanted : Object.keys(scenarios)) {
        const result = await scenarios[name]();
        console.log(name, JSON.stringify(result));
        if (result.halfRate) process.exitCode = 1;
    }
    if (app.errors.length) console.log('Page errors:', app.errors);
} finally {
    await app.close();
}
