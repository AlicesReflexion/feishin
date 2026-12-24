// Drives the built app over the DevTools protocol: real input events in, Chromium traces out.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { startMockServer } from './mock-server.mjs';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const { version } = createRequire(import.meta.url)('../../package.json');

const CATEGORIES = ['blink.user_timing', 'gpu', 'viz', 'benchmark', 'cc'];

async function connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
        socket.onopen = resolve;
        socket.onerror = () => reject(new Error(`Cannot connect to ${url}`));
    });
    let nextId = 0;
    const pending = new Map();
    const listeners = new Map();
    socket.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        if (message.id) {
            const { reject, resolve } = pending.get(message.id);
            pending.delete(message.id);
            if (message.error) reject(new Error(message.error.message));
            else resolve(message.result);
        } else {
            listeners.get(message.method)?.forEach((listener) => listener(message.params));
        }
    };
    return {
        close: () => socket.close(),
        on: (method, listener) =>
            listeners.set(method, [...(listeners.get(method) ?? []), listener]),
        send: (method, params = {}) =>
            new Promise((resolve, reject) => {
                const id = ++nextId;
                pending.set(id, { reject, resolve });
                socket.send(JSON.stringify({ id, method, params }));
            }),
    };
}

// Records six seconds of video in the app itself, so the repo needs no binary fixture. The bars on
// the top edge encode the frame number, which lets a screenshot prove which frame was on screen.
const RECORD_VIDEO = `(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1200;
    const c = canvas.getContext('2d');
    let frame = 0;
    const timer = setInterval(() => {
        c.fillStyle = 'hsl(' + (180 + 20 * Math.sin(frame / 20)) + ' 60% 45%)';
        c.fillRect(0, 0, 1200, 1200);
        for (let i = 0; i < 40; i++) {
            c.fillStyle = 'hsl(' + (i * 9) + ' 70% ' + (30 + (i % 40)) + '%)';
            c.beginPath();
            c.arc(600 + 380 * Math.cos(frame / 15 + i), 640 + 380 * Math.sin(frame / 20 + i * 2), 50, 0, 7);
            c.fill();
        }
        for (let bit = 0; bit < 10; bit++) {
            c.fillStyle = (frame >> bit) & 1 ? '#fff' : '#000';
            c.fillRect(100 + bit * 100, 60, 100, 100);
        }
        frame++;
    }, 1000 / 30);
    const recorder = new MediaRecorder(canvas.captureStream(30), {
        mimeType: 'video/mp4;codecs=avc1.640028',
        videoBitsPerSecond: 8e6,
    });
    const parts = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    recorder.start();
    await new Promise((resolve) => setTimeout(resolve, 6000));
    recorder.stop();
    await new Promise((resolve) => (recorder.onstop = resolve));
    clearInterval(timer);
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(text);
})()`;

// `account` signs in to a real server instead of the mock one, and `state` is that of the mock one
export async function launch({
    account: realAccount,
    height = 1300,
    state = {},
    storage = {},
    width = 2300,
} = {}) {
    const server = await startMockServer();
    Object.assign(server.state, state);
    // BENCH_PROFILE keeps the profile, to start with a warm shader cache like a second launch
    const kept = process.env.BENCH_PROFILE;
    if (kept) fs.mkdirSync(kept, { recursive: true });
    const profile = kept ?? fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-flight-'));
    fs.writeFileSync(
        path.join(profile, 'config.json'),
        JSON.stringify({
            bounds: { height, width, x: 40, y: 40 },
            disable_auto_updates: true,
            window_enable_tray: false,
        }),
    );
    const env = { ...process.env, DISABLE_AUTO_UPDATES: '1' };
    delete env.ELECTRON_RUN_AS_NODE;
    const port = 9400 + Math.floor(Math.random() * 400);
    const child = spawn(
        createRequire(import.meta.url)('electron'),
        [
            '.',
            `--user-data-dir=${profile}`,
            `--remote-debugging-port=${port}`,
            // The window may sit behind others while this runs
            '--disable-backgrounding-occluded-windows',
        ],
        { env, stdio: 'ignore' },
    );
    const close = async () => {
        if (process.platform === 'win32') {
            spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        } else child.kill('SIGKILL');
        server.close();
        await sleep(300);
        if (!kept)
            fs.rmSync(profile, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 });
    };

    try {
        const get = async (what) => (await fetch(`http://127.0.0.1:${port}/json/${what}`)).json();
        let target;
        for (let i = 0; i < 100 && !target; i++) {
            await sleep(150);
            target = await get('list')
                .then((list) => list.find((entry) => entry.url.includes('index.html')))
                .catch(() => undefined);
        }
        if (!target) throw new Error('The app did not open a window. Run `pnpm run build` first.');
        const browser = await connect((await get('version')).webSocketDebuggerUrl);
        const page = await connect(target.webSocketDebuggerUrl);
        const errors = [];
        page.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) =>
            errors.push(d.exception?.description ?? d.text),
        );
        await page.send('Runtime.enable');
        await page.send('Page.enable');

        const evaluate = async (expression) => {
            const { exceptionDetails, result } = await page.send('Runtime.evaluate', {
                awaitPromise: true,
                expression,
                returnByValue: true,
                userGesture: true,
            });
            if (exceptionDetails) {
                throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
            }
            return result.value;
        };
        const until = async (expression, timeout = 8000) => {
            const deadline = Date.now() + timeout;
            while (Date.now() < deadline) {
                const value = await evaluate(`Boolean(${expression})`).catch(() => undefined);
                if (value) return value;
                await sleep(30);
            }
            const state = await evaluate(
                'location.href + document.body.innerText.slice(0, 300)',
            ).catch(String);
            throw new Error(`Timed out waiting for: ${expression}\n${state}\n${errors.join()}`);
        };

        const cached = path.join(os.tmpdir(), 'feishin-flight-cover-v1.mp4');
        if (!fs.existsSync(cached)) {
            fs.writeFileSync(cached, Buffer.from(await evaluate(RECORD_VIDEO), 'base64'));
        }
        server.state.video = fs.readFileSync(cached);

        const account = realAccount ?? {
            credential: 'u=bench&s=salt&t=token',
            features: {},
            id: 'bench',
            name: 'Bench',
            type: 'subsonic',
            url: server.url,
            userId: 'bench',
            username: 'bench',
        };
        const extraStorage = Object.entries(storage)
            .map((entry) => `localStorage.setItem(${entry.map((text) => JSON.stringify(text))});`)
            .join('\n');
        await page.send('Page.addScriptToEvaluateOnNewDocument', {
            source: `if (location.protocol !== 'about:') {
                // No release notes, analytics or update dialog
                localStorage.setItem('version', ${JSON.stringify(JSON.stringify(version))});
                localStorage.setItem('umami.disabled', '1');
                localStorage.setItem('store_authentication', ${JSON.stringify(
                    JSON.stringify({
                        state: { currentServer: account, serverList: { [account.id]: account } },
                        version: 2,
                    }),
                )});
                ${extraStorage} }`,
        });

        await page.send('Page.reload');
        await until(`document.querySelector('#main-content')`);
        // A fresh profile brings up a notice about its settings after a few seconds
        await evaluate(`(() => { const style = document.createElement('style');
            style.textContent = '[class*=Notifications-root] { display: none }';
            document.head.append(style); })()`);

        const mouse = (type, x, y, extra) =>
            page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });

        return {
            click: async (x, y, hover = 250, held = hover ? 70 : 0) => {
                await mouse('mouseMoved', x - 3, y - 3);
                await mouse('mouseMoved', x, y);
                await sleep(hover);
                const button = { button: 'left', buttons: 1, clickCount: 1 };
                await mouse('mousePressed', x, y, button);
                await sleep(held);
                await mouse('mouseReleased', x, y, { ...button, buttons: 0 });
            },
            close,
            errors,
            evaluate,
            goto: (hash) => evaluate(`location.hash = ${JSON.stringify(hash)}`),
            mouse,
            page,
            screenshot: async (file) => {
                const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
                fs.writeFileSync(file, Buffer.from(data, 'base64'));
            },
            server: server.state,
            // Runs `action` while recording and returns the trace events
            trace: async (action) => {
                const done = new Promise((resolve) =>
                    browser.on('Tracing.tracingComplete', ({ stream }) => resolve(stream)),
                );
                await browser.send('Tracing.start', {
                    traceConfig: { includedCategories: CATEGORIES },
                    transferMode: 'ReturnAsStream',
                });
                await action();
                await browser.send('Tracing.end');
                const handle = await done;
                let text = '';
                for (let eof = false; !eof;) {
                    const part = await browser.send('IO.read', { handle, size: 4 << 20 });
                    text += part.base64Encoded ? Buffer.from(part.data, 'base64') : part.data;
                    eof = part.eof;
                }
                await browser.send('IO.close', { handle });
                return JSON.parse(text).traceEvents;
            },
            until,
        };
    } catch (error) {
        await close();
        throw error;
    }
}

// How evenly frames reached the screen between two performance marks, in ms from the first or `zero`
export function pacing(events, from, to, interval, zero = from) {
    const at = (name) => events.find((e) => e.cat?.includes('user_timing') && e.name === name)?.ts;
    const start = at(from);
    const end = at(to);
    const origin = at(zero);
    if (start === undefined || end === undefined || origin === undefined)
        throw new Error(`Missing mark ${from}/${to}/${zero}`);
    const within = (e) => e.ts >= start && e.ts <= end;
    const shown = events
        .filter((e) => e.name === 'Display::FrameDisplayed' && within(e))
        .map((e) => e.ts)
        .sort((a, b) => a - b);
    if (!shown.length) throw new Error('The trace has no frames in it');
    const late = [];
    const times = [start, ...shown, end];
    for (let i = 1; i < times.length; i++) {
        const gap = (times[i] - times[i - 1]) / 1000;
        if (gap > interval * 1.5) {
            late.push([Math.round((times[i - 1] - origin) / 1000), Number(gap.toFixed(1))]);
        }
    }
    return {
        halfRate: events.filter((e) => e.name.endsWith('skip_vsync') && within(e)).length,
        ideal: Math.round((end - start) / 1000 / interval),
        late,
        shown: shown.length,
    };
}
