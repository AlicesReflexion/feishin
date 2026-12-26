import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { beforeEach } from 'node:test';
import { createServer } from 'vite';

// The cast module with a fake speaker behind it. Answers to LOAD come when the test says so.
// It clears old files out of the temp folder when it starts, and Feishin may be casting right now.
const temp = mkdtempSync(join(tmpdir(), 'feishin-speaker-'));
for (const name of ['TEMP', 'TMP', 'TMPDIR']) process.env[name] = temp;

const ipc = new EventEmitter();
const handlers = {};
const sent = [];
const commands = [];
let loads = [];
let probes = {};
let focused = false;
let followed;

class FakePlayer extends EventEmitter {
    static APP_ID = 'media';
    media = { currentSession: null };
    getStatus = (cb) => cb(null, this.media.currentSession);
    load(media, options, cb) {
        const title = media.metadata.title;
        commands.push(`load ${title}`);
        loads.push({
            answer: () =>
                cb(null, { currentItemId: loads.length, currentTime: 0, mediaSessionId: title, playerState: 'PLAYING' }),
            fail: (message = 'Load failed') => cb(new Error(message)),
        });
    }
    queueInsert = (items, _options, cb) => {
        commands.push(`queue ${items[0].media.metadata.title}`);
        cb(null, { items: [{ itemId: 1 }, { itemId: 2 }] });
    };
    queueRemove = (_ids, _options, cb) => cb(null, {});
}
for (const name of ['pause', 'play', 'stop']) {
    FakePlayer.prototype[name] = function (cb) {
        commands.push(`${name} ${this.media.currentSession.mediaSessionId}`);
        cb(null, {});
    };
}
FakePlayer.prototype.seek = function (seconds, cb) {
    commands.push(`seek ${seconds} ${this.media.currentSession.mediaSessionId}`);
    cb(null, {});
};

let player;
class FakeClient extends EventEmitter {
    client = { socket: { localAddress: '127.0.0.1' } };
    close() {}
    connect = (_options, cb) => cb();
    getSessions = (cb) => cb(null, []);
    getVolume = (cb) => cb(null, { level: 0.5 });
    launch = (_app, cb) => cb(null, (player = new FakePlayer()));
    stop = (_app, cb) => cb(null);
}

const mainWindow = {
    isFocused: () => focused,
    webContents: { send: (channel, payload) => sent.push([channel, payload]) },
};
globalThis.castFakes = {
    app: new EventEmitter(),
    Client: FakeClient,
    DefaultMediaReceiver: FakePlayer,
    follow: (position) => (followed = position),
    getMainWindow: () => mainWindow,
    ipcMain: Object.assign(ipc, { handle: (name, handler) => (handlers[name] = handler) }),
    net: {},
    probe: (url) => probes[Object.keys(probes).find((key) => url.includes(key))] ?? { seconds: 0 },
};
const fakes = {
    '../../../index': 'export const { getMainWindow } = globalThis.castFakes;',
    './cast-spectrum':
        'export const createCastSpectrum = () => ({ follow: globalThis.castFakes.follow });',
    './opus-file':
        'export const probe = async (url) => globalThis.castFakes.probe(url); export const transcodeToOpus = () => {};',
    '/@/main/logger': 'export default { info() {} };',
    'castv2-client': 'export const { Client, DefaultMediaReceiver } = globalThis.castFakes;',
    electron: 'export const { app, ipcMain, net } = globalThis.castFakes;',
};
// Stays open for the modules that are only imported once they are needed.
const vite = await createServer({
    appType: 'custom',
    configFile: false,
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    plugins: [
        {
            enforce: 'pre',
            load: (id) => (id.startsWith('\0fake:') ? fakes[id.slice(6)] : undefined),
            name: 'fakes',
            resolveId: (id) => (id in fakes ? `\0fake:${id}` : undefined),
        },
    ],
    server: { middlewareMode: true, watch: null, ws: false },
    ssr: { noExternal: ['castv2-client', 'electron'] },
});
await vite.ssrLoadModule(resolve('src/main/features/core/cast/index.ts'));

const settle = () => new Promise((done) => setTimeout(done, 20));
const send = async (channel, ...args) => {
    ipc.emit(channel, {}, ...args);
    await settle();
};
const play = (title) =>
    send('dlna-play-url', { metadata: { title }, url: `http://127.0.0.1:1/${title}` });
const toasts = () => sent.filter(([channel]) => channel === 'renderer-dlna-toast');
// Every probe of the next track to load waits until it is told to go on.
function slowProbe() {
    let go;
    const { probe } = globalThis.castFakes;
    globalThis.castFakes.probe = () => new Promise((done) => (go = () => done({ seconds: 0 })));
    return () => {
        globalThis.castFakes.probe = probe;
        return () => go();
    };
}

beforeEach(async () => {
    await handlers['dlna-disconnect']();
    await handlers['dlna-connect']({}, { controlUrl: 'http://127.0.0.1:8009', name: 'Speaker' });
    commands.length = 0;
    sent.length = 0;
    loads = [];
    probes = {};
});

test.after(async () => {
    await handlers['dlna-disconnect']();
    await vite.close();
    // The media server of the module has no reason to close.
    rmSync(temp, { force: true, recursive: true });
    setTimeout(() => process.exit(), 50);
});

test('commands wait for the track that is loading, and keep their order', async () => {
    await play('one');
    loads[0].answer();
    await play('two');
    await send('dlna-seek', 13);
    await send('dlna-pause');
    await send('dlna-seek', 90);
    await send('dlna-play');
    assert.deepEqual(commands, ['load one', 'load two']);
    loads[1].answer();
    await settle();
    assert.deepEqual(commands.slice(2), ['seek 13 two', 'pause two', 'seek 90 two', 'play two']);
});

test('a stop reaches a track that was still loading, without an error', async () => {
    await play('one');
    await send('dlna-stop');
    assert.deepEqual(commands, ['load one']);
    loads[0].answer();
    await settle();
    assert.deepEqual(commands, ['load one', 'stop one']);

    await play('two');
    await send('dlna-stop');
    loads[1].fail();
    await settle();
    assert.deepEqual(toasts(), []);
});

test('a track that is still being prepared holds nothing up', async () => {
    await play('one');
    loads[0].answer();
    await settle();

    const slow = slowProbe();
    await play('slow');
    const go = slow();
    await send('dlna-stop');
    assert.deepEqual(commands, ['load one', 'stop one']);

    await play('three');
    loads[1].answer();
    await send('dlna-pause');
    assert.deepEqual(commands.slice(2), ['load three', 'pause three']);
    go();
    await settle();
    assert.deepEqual(commands.slice(4), [], 'the slow track stays dropped');
});

test('commands for a track that was skipped are dropped', async () => {
    await play('one');
    await send('dlna-seek', 50);
    await play('two');
    loads[0].fail('Load cancelled');
    loads[1].answer();
    await settle();
    assert.deepEqual(commands, ['load one', 'load two']);
    assert.deepEqual(toasts(), []);
});

test('an error after a gapless advance is about the new track', async () => {
    await play('one');
    loads[0].answer();
    await settle();
    await send('dlna-set-next-url', {
        metadata: { title: 'two' },
        url: 'http://127.0.0.1:1/two',
    });
    assert.deepEqual(commands, ['load one', 'queue two']);
    player.emit('status', { currentItemId: 2, mediaSessionId: 'one', playerState: 'PLAYING' });
    assert.deepEqual(sent.at(-1), ['renderer-dlna-track-ended', { gapless: true }]);
    const failed = { currentItemId: 2, idleReason: 'ERROR', playerState: 'IDLE' };
    player.emit('status', failed);
    player.emit('status', failed);
    assert.equal(toasts().length, 1);
    assert.match(toasts()[0][1].message, /could not reach Feishin/);
});

test('the visualizer follows the speaker while the window can show it', async () => {
    const { app } = globalThis.castFakes;
    const playing = { currentItemId: 1, currentTime: 60, playerState: 'PLAYING' };
    const near = (seconds) =>
        assert.ok(Math.abs(followed.seconds - seconds) < 0.5, `${followed.seconds} s`);
    ipc.emit('player-spectrum-visible', { sender: mainWindow.webContents }, true, true);
    await play('one');
    loads[0].answer();
    await settle();

    assert.equal(followed, undefined, 'not without focus');
    player.emit('status', playing);
    focused = true;
    app.emit('browser-window-focus');
    near(60);
    const { url } = followed;
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/cast\/\w+\?original$/);
    player.emit('status', { ...playing, currentTime: 100 });
    near(100);
    assert.equal(followed.url, url);

    player.emit('status', { ...playing, playerState: 'PAUSED' });
    assert.equal(followed, undefined);
    player.emit('status', playing);
    near(60);
    await play('two');
    assert.equal(followed, undefined, 'not while a track is loading');
    loads[1].answer();
    await settle();
    near(0);
    assert.notEqual(followed.url, url);
    player.emit('close');
    assert.equal(followed, undefined, 'not after the app on the speaker was closed');

    ipc.emit('player-spectrum-visible', { sender: mainWindow.webContents }, false, false);
    assert.equal(followed, undefined);
    focused = false;
});

test('a track the speaker refuses is reported', async () => {
    await play('one');
    loads[0].fail();
    await settle();
    assert.equal(toasts().length, 1);
});
