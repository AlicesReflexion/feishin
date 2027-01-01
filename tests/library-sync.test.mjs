/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test, { afterEach, beforeEach, mock } from 'node:test';
import { runnerImport } from 'vite';

const { LibrarySync } = (
    await runnerImport('./src/renderer/api/subsonic/library/library-sync.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

const TABLES = [
    'albums',
    'artists',
    'composers',
    'genres',
    'performances',
    'pieces',
    'relations',
    'songs',
    'userAlbums',
    'userArtists',
    'userSongs',
];
const genres = (...names) => ({
    genres: {
        albumCount: names.map(() => 1),
        id: names,
        name: names,
        songCount: names.map(() => 1),
    },
});
const file = (revision, ...names) => ({
    musicFolders: ['Music'],
    revision,
    tables: {
        ...Object.fromEntries(TABLES.map((name) => [name, { id: [] }])),
        ...genres(...names),
    },
    version: 1,
});

// Lets promises that are done go on
const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
};

class FakeSocket {
    readyState = 0;
    sent = [];

    close() {
        this.readyState = 3;
    }
    async drop(code = 1006) {
        this.readyState = 3;
        this.onclose({ code });
        await settle();
    }
    async open() {
        this.readyState = 1;
        this.onopen();
        await settle();
    }
    async say(message) {
        this.onmessage({ data: JSON.stringify(message) });
        await settle();
    }
    send(text) {
        this.sent.push(JSON.parse(text));
    }
}

const start = async ({ actions, files = [], isUp = true, stored } = {}) => {
    const seen = { actions: [], changes: [], pings: 0, sockets: [], written: [] };
    const sync = new LibrarySync({
        connect: () => {
            seen.sockets.push(new FakeSocket());
            return seen.sockets.at(-1);
        },
        onChange: (tables, isLate) => seen.changes.push([tables, isLate]),
        ping: async () => {
            seen.pings++;
            return typeof isUp === 'function' ? isUp() : isUp;
        },
        read: async () => stored,
        readActions: async () => actions,
        request: async () => {
            const next = await files.shift();
            if (!next) throw new Error('Not there');
            return next;
        },
        write: async (written) => {
            seen.file = written;
            seen.written.push(written?.revision);
        },
        writeActions: async (queued) => {
            seen.actions = structuredClone(queued);
        },
    });
    await settle();
    return {
        ...seen,
        names: async () => {
            const answer = await sync.answer('getGenres', {});
            return answer && answer.body.genres.genre.map(({ value }) => value);
        },
        seen,
        sync,
    };
};

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
afterEach(() => mock.timers.reset());

test('the first time, the server answers until the library is there', async () => {
    const { changes, names, sockets, written } = await start({ files: [file('r1', 'Rock')] });
    assert.equal(await names(), null);
    await sockets[0].open();
    assert.deepEqual(sockets[0].sent, [{ since: 'r1', type: 'subscribe' }]);
    assert.deepEqual(written, ['r1']);
    // Not before the pages are told
    assert.equal(await names(), null);
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    assert.deepEqual(await names(), ['Rock']);
    assert.deepEqual(changes, [[[...TABLES, 'order'], true]]);
});

test('the stored copy answers at once and gets what it missed', async () => {
    const { changes, names, sockets, written } = await start({ stored: file('r1', 'Rock') });
    assert.deepEqual(await names(), ['Rock']);
    await sockets[0].open();
    assert.deepEqual(sockets[0].sent, [{ since: 'r1', type: 'subscribe' }]);

    // Told once, after the last part
    await sockets[0].say({ more: true, revision: 'r2', tables: genres('Jazz'), type: 'changes' });
    assert.deepEqual(changes, []);
    await sockets[0].say({ more: false, revision: 'r2', type: 'changes' });
    // What the server has shown until now can have another order
    assert.deepEqual(changes, [[['order', 'genres'], true]]);
    assert.deepEqual(await names(), ['Jazz', 'Rock']);

    await sockets[0].say({
        more: false,
        removed: { genres: ['Rock'] },
        revision: 'r3',
        type: 'changes',
    });
    assert.deepEqual(changes.at(-1), [['genres'], false]);
    assert.deepEqual(await names(), ['Jazz']);
    await sockets[0].say({ more: false, revision: 'r4', type: 'changes' });
    assert.equal(changes.length, 2);
    assert.deepEqual(written, []);
});

test('a stored copy from before there was classical music is loaded again', async () => {
    const stored = file('r1', 'Old');
    delete stored.tables.pieces;
    const { names, sockets } = await start({ files: [file('r1', 'New')], stored });
    assert.equal(await names(), null);
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    assert.deepEqual(await names(), ['New']);
});

test('an older server has no relations or classical music', async () => {
    const old = file('r1', 'Rock');
    for (const name of ['composers', 'performances', 'pieces', 'relations'])
        delete old.tables[name];
    const { names, sockets } = await start({ files: [old] });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    assert.deepEqual(await names(), ['Rock']);
});

test('the library is loaded again if the server lost track', async () => {
    const { changes, names, sockets } = await start({
        files: [file('r9', 'New')],
        stored: file('r1', 'Old'),
    });
    await sockets[0].open();
    await sockets[0].say({ type: 'reset' });
    assert.deepEqual(sockets[0].sent.at(-1), { since: 'r9', type: 'subscribe' });
    await sockets[0].say({ more: false, revision: 'r9', type: 'changes' });
    assert.deepEqual(await names(), ['New']);
    // When the server takes over, and when the new copy does
    assert.deepEqual(changes, [
        [TABLES, true],
        [['order', ...TABLES], true],
    ]);
});

test('a copy the server cannot use anymore does not answer', async () => {
    const files = [];
    const { names, sockets } = await start({ files, stored: file('r1', 'Old') });
    await sockets[0].open();
    await sockets[0].say({ type: 'reset' });
    // It could not be loaded
    assert.equal(sockets[0].readyState, 3);
    assert.equal(await names(), null);
    files.push(file('r9', 'New'));
    mock.timers.tick(1000);
    await sockets[1].open();
    await sockets[1].say({ more: false, revision: 'r9', type: 'changes' });
    assert.deepEqual(await names(), ['New']);
});

test('an answer about the connection before does not bring back such a copy', async () => {
    const isUp = Promise.withResolvers();
    const files = [Promise.withResolvers().promise];
    const { names, sockets } = await start({
        files,
        isUp: isUp.promise,
        stored: file('r1', 'Old'),
    });
    await sockets[0].drop();
    mock.timers.tick(1000);
    await sockets[1].open();
    await sockets[1].say({ type: 'reset' });
    isUp.resolve(false);
    await settle();
    assert.equal(await names(), null);
});

test('it waits if the server never likes the library', async () => {
    const files = [file('r2'), file('r3')];
    const { sockets } = await start({ files, stored: file('r1') });
    await sockets[0].open();
    await sockets[0].say({ type: 'reset' });
    await sockets[0].say({ type: 'reset' });
    assert.equal(files.length, 1);
    assert.equal(sockets[0].readyState, 3);
});

test('a library that arrives after its connection is gone is not used', async () => {
    const late = Promise.withResolvers();
    const { names, sockets, written } = await start({ files: [late.promise, file('r2', 'New')] });
    await sockets[0].open();
    await sockets[0].drop();
    mock.timers.tick(1000);
    await sockets[1].open();
    late.resolve(file('r1', 'Old'));
    await settle();
    await sockets[1].say({ more: false, revision: 'r2', type: 'changes' });
    assert.deepEqual(await names(), ['New']);
    assert.deepEqual(written, ['r2']);
});

test('it connects again and goes on from where it was', async () => {
    const { names, pings, seen, sockets, sync } = await start({ stored: file('r1', 'Rock') });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r2', type: 'changes' });
    await sockets[0].drop();
    assert.deepEqual(await names(), ['Rock']);
    mock.timers.tick(999);
    assert.equal(sockets.length, 1);
    mock.timers.tick(1);
    assert.equal(sockets.length, 2);
    await sockets[1].open();
    assert.deepEqual(sockets[1].sent, [{ since: 'r2', type: 'subscribe' }]);
    assert.equal(pings, 0);
    await sockets[1].say({ more: false, revision: 'r2', type: 'changes' });

    // A connection that says nothing is dead, even if nobody closes it
    await sockets[1].say({ type: 'alive' });
    mock.timers.tick(59_000);
    await sockets[1].say({ type: 'alive' });
    mock.timers.tick(59_000);
    assert.equal(sockets.length, 2);
    mock.timers.tick(1000);
    assert.equal(sockets[1].readyState, 3);
    sync.retryNow();
    assert.equal(sockets.length, 3);
    mock.timers.tick(9000);
    assert.equal(sockets.length, 3);
    assert.equal(seen.pings, 0);
});

test('without a socket the server answers everything', async () => {
    const { names, seen, sockets } = await start({ stored: file('r1', 'Rock') });
    await sockets[0].drop();
    assert.equal(seen.pings, 1);
    assert.equal(await names(), null);
    // What it has answered before can be old
    assert.deepEqual(seen.changes, [[TABLES, true]]);
    mock.timers.tick(1000);
    await sockets[1].drop();
    mock.timers.tick(1999);
    assert.equal(sockets.length, 2);
    mock.timers.tick(1);
    // It also counts for nothing if it only opens
    await sockets[2].open();
    assert.equal(await names(), null);
    mock.timers.tick(60_000);
    await settle();
    assert.equal(seen.pings, 3);
    assert.equal(await names(), null);
    mock.timers.tick(4000);
    await sockets[3].open();
    await sockets[3].say({ more: false, revision: 'r1', type: 'changes' });
    assert.deepEqual(await names(), ['Rock']);
});

test('the copy takes over once the server is down too', async () => {
    let isUp = true;
    const { names, seen, sockets } = await start({
        isUp: () => isUp,
        stored: file('r1', 'Rock'),
    });
    await sockets[0].drop();
    assert.equal(await names(), null);
    isUp = false;
    mock.timers.tick(1000);
    await sockets[1].drop();
    assert.deepEqual(await names(), ['Rock']);
    // The first time for what the server showed, and now for what the copy does
    assert.deepEqual(seen.changes, [
        [TABLES, true],
        [['order', ...TABLES], true],
    ]);
});

test('without the server the copy still answers', async () => {
    const { names, sockets } = await start({ isUp: false, stored: file('r1', 'Rock') });
    await sockets[0].drop();
    assert.deepEqual(await names(), ['Rock']);
});

test('a library that cannot be loaded is tried again later', async () => {
    const files = [];
    const { names, sockets } = await start({ files });
    await sockets[0].open();
    assert.equal(await names(), null);
    files.push(file('r1', 'Rock'));
    mock.timers.tick(1000);
    await sockets[1].open();
    await sockets[1].say({ more: false, revision: 'r1', type: 'changes' });
    assert.deepEqual(await names(), ['Rock']);
});

test('the copy is only stored again after many changes', async () => {
    const { sockets, written } = await start({ stored: file('r1') });
    await sockets[0].open();
    const change = (revision, count) =>
        sockets[0].say({
            more: false,
            revision,
            tables: genres(...Array.from({ length: count }, (_, i) => `${i}`)),
            type: 'changes',
        });
    await change('r2', 999);
    mock.timers.tick(30_000);
    assert.deepEqual(written, []);
    await change('r3', 1);
    // Not while there is more
    mock.timers.tick(29_000);
    await change('r4', 1);
    mock.timers.tick(29_000);
    assert.deepEqual(written, []);
    mock.timers.tick(1000);
    assert.deepEqual(written, ['r4']);
});

test('the copy is stored again some time after small changes', async () => {
    const { sockets, written } = await start({ stored: file('r1') });
    await sockets[0].open();
    for (let minute = 1; minute <= 25; minute++) {
        const revision = `r${minute}`;
        await sockets[0].say({ more: false, revision, tables: genres('Rock'), type: 'changes' });
        mock.timers.tick(30_000);
        await sockets[0].say({ type: 'alive' });
        mock.timers.tick(30_000);
    }
    assert.deepEqual(written, ['r10', 'r20']);
});

const starred = async (sync) => {
    const { body } = await sync.answer('getStarred2', {});
    return body.starred2.album.map(({ id }) => id);
};
const albums = (...ids) => ({
    albums: {
        artists: ids.map(() => ['ar-1']),
        discTitles: ids.map(() => []),
        genres: ids.map(() => []),
        id: ids,
        name: ids,
        path: ids,
        recordLabels: ids.map(() => []),
        releaseTypes: ids.map(() => []),
    },
});
const withAlbums = () => {
    const stored = file('r1');
    const artists = { id: ['ar-1'], name: ['Artist'], roles: [['albumartist']] };
    Object.assign(stored.tables, { ...albums('al-1', 'al-2'), artists });
    return stored;
};

test('actions are sent one after the other, and show right away', async () => {
    const { seen, sockets, sync } = await start({ stored: withAlbums() });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    // Nobody waits for the server
    const accepted = { body: {} };
    assert.deepEqual(await sync.answer('star', { albumId: ['al-1', 'al-2'] }), accepted);
    assert.deepEqual(await sync.answer('unstar', { albumId: ['al-1'] }), accepted);
    assert.deepEqual(await sync.answer('setRating', { id: ['al-2'], rating: ['4'] }), accepted);
    assert.deepEqual(await starred(sync), ['al-2']);
    // The server is still behind
    await sockets[0].say({
        more: false,
        revision: 'r2',
        tables: { userAlbums: { id: ['al-1', 'al-2'], rating: [0, 0], starred: [5, null] } },
        type: 'changes',
    });
    assert.deepEqual(await starred(sync), ['al-2']);
    assert.equal(seen.actions.length, 4);

    const sent = () => sockets[0].sent.slice(1);
    assert.deepEqual(
        sent().map(({ item, type }) => [type, item]),
        [['star', 'al-1']],
    );
    await sockets[0].say({ id: 'another', type: 'done' });
    assert.equal(sent().length, 1);
    await sockets[0].say({ id: sent()[0].id, type: 'done' });
    await sockets[0].say({ id: sent()[1].id, type: 'done' });

    // It has a problem right now
    await sockets[0].say({ code: 'error', id: sent()[2].id, retry: true, type: 'failed' });
    assert.equal(sent().length, 3);
    mock.timers.tick(5000);
    assert.deepEqual(sent()[3], sent()[2]);
    // The item is gone, and the others don't wait for it
    await sockets[0].say({ code: 'notFound', id: sent()[3].id, retry: false, type: 'failed' });
    assert.equal(sent()[4].rating, 4);
    await sockets[0].say({ id: sent()[4].id, type: 'done' });
    assert.deepEqual(seen.actions, []);
    assert.equal(sent().length, 5);
});

test('actions wait for the server to come back', async () => {
    const { seen, sockets, sync } = await start({ isUp: false, stored: withAlbums() });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    await sync.answer('star', { albumId: ['al-1'] });
    await sockets[0].drop();
    assert.deepEqual(await sync.answer('star', { albumId: ['al-2'] }), { body: {} });
    assert.equal(seen.actions.length, 2);

    // Even until the next start
    const next = await start({ actions: seen.actions, stored: withAlbums() });
    assert.deepEqual((await starred(next.sync)).toSorted(), ['al-1', 'al-2']);
    // This one has to wait for those
    assert.deepEqual(await next.sync.answer('unstar', { albumId: ['al-1'] }), { body: {} });
    await next.sockets[0].open();
    // The server could have another library by now
    assert.deepEqual(
        next.sockets[0].sent.map(({ type }) => type),
        ['subscribe'],
    );
    await next.sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    assert.deepEqual(next.sockets[0].sent[1], sockets[0].sent[1]);
    assert.deepEqual(
        next.seen.actions.map(({ item, type }) => [type, item]),
        [
            ['star', 'al-1'],
            ['star', 'al-2'],
            ['unstar', 'al-1'],
        ],
    );
    // What the server showed until it had them is too old
    const [socket] = next.sockets;
    const echo = { tables: { userAlbums: { id: ['al-1'], rating: [0], starred: [null] } } };
    const change = { ...echo, more: false, revision: 'r2', type: 'changes' };
    for (const { id } of next.seen.actions) await socket.say({ id, type: 'done' });
    assert.deepEqual(next.seen.actions, []);
    await socket.say(change);
    assert.deepEqual(next.seen.changes, [
        [['order'], true],
        // Once, after the last one
        [['actions', 'userAlbums', 'userArtists', 'userSongs'], true],
        [['userAlbums'], false],
    ]);
    // This one doesn't have to wait
    await next.sync.answer('star', { albumId: ['al-1'] });
    await socket.say({ id: socket.sent.at(-1).id, type: 'done' });
    assert.equal(next.seen.changes.length, 3);
});

test('actions that arrive while the copy catches up do not cause a refresh of their own', async () => {
    const actions = [{ id: 'one', item: 'al-1', time: 1, type: 'star' }];
    const { changes, sockets } = await start({ actions, stored: withAlbums() });
    await sockets[0].open();
    await sockets[0].say({
        more: true,
        revision: 'r2',
        tables: genres('Jazz'),
        type: 'changes',
    });
    await sockets[0].say({ id: 'one', type: 'done' });
    await sockets[0].say({ more: false, revision: 'r3', type: 'changes' });
    assert.equal(changes.length, 1);
    assert.deepEqual(changes[0][0].toSorted(), [
        'actions',
        'genres',
        'order',
        'userAlbums',
        'userArtists',
        'userSongs',
    ]);
});

test('what the server does not know yet is not stored as if it did', async () => {
    const { seen, sockets, sync } = await start({ isUp: false, stored: withAlbums() });
    await sockets[0].open();
    const user = { id: ['al-1', 'al-2'], rating: [3, 0], starred: [null, 5] };
    await sockets[0].say({
        more: false,
        revision: 'r2',
        tables: { userAlbums: user },
        type: 'changes',
    });
    await sockets[0].drop();
    await sync.answer('star', { albumId: ['al-1'] });
    await sync.answer('unstar', { albumId: ['al-2'] });
    await sync.answer('star', { artistId: ['ar-1'] });
    mock.timers.tick(10 * 60_000);
    assert.equal(seen.file.revision, 'r2');
    assert.deepEqual(seen.file.tables.userAlbums, user);
    assert.deepEqual(seen.file.tables.userArtists, { id: [] });
    assert.deepEqual(await starred(sync), ['al-1']);
});

test('a play counts from the start of the song', async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
    const { sockets, sync } = await start({ stored: withAlbums() });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    const scrobble = async (id, submission) => {
        void sync.answer('scrobble', { id: [id], submission: [submission] });
        await settle();
        const { id: sentId, time, type } = sockets[0].sent.at(-1);
        await sockets[0].say({ id: sentId, type: 'done' });
        return [type, time];
    };
    assert.deepEqual(await scrobble('tr-1', 'false'), ['nowPlaying', 1000]);
    mock.timers.tick(500);
    assert.deepEqual(await scrobble('tr-1', 'true'), ['play', 1000]);
    // Two plays never have the same time
    assert.deepEqual(await scrobble('tr-1', 'true'), ['play', 1500]);
    await scrobble('tr-1', 'false');
    mock.timers.tick(500);
    assert.deepEqual(await scrobble('tr-2', 'true'), ['play', 2000]);
});

test('nothing that waits undoes what went another way since', async () => {
    const { seen, sockets, sync } = await start({ stored: withAlbums() });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    await sockets[0].drop();
    void sync.answer('star', { albumId: ['al-1', 'al-2'] });
    void sync.answer('setRating', { id: ['al-1'], rating: ['4'] });
    await settle();
    mock.timers.tick(1000);
    // The server is there, but not its socket
    await sockets[1].drop();
    assert.equal(await sync.answer('unstar', { albumId: ['al-1'] }), null);
    assert.deepEqual(
        seen.actions.map(({ item, type }) => [type, item]),
        [
            ['star', 'al-2'],
            ['rate', 'al-1'],
        ],
    );
    mock.timers.tick(2000);
    await sockets[2].open();
    await sockets[2].say({ more: false, revision: 'r1', type: 'changes' });
    // The server never had that star, so it has no news about it
    assert.deepEqual(await starred(sync), ['al-2']);
});

test('an action stays behind an older one that is on its way', async () => {
    const { sockets, sync } = await start({ stored: withAlbums() });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    await sockets[0].drop();
    await sync.answer('star', { albumId: ['al-1'] });
    mock.timers.tick(1000);
    // The server is there, but not its socket
    await sockets[1].drop();
    mock.timers.tick(2000);
    await sockets[2].open();
    await sockets[2].say({ more: true, revision: 'r2', type: 'changes' });
    const sent = () => sockets[2].sent.filter(({ item }) => item).map(({ type }) => type);
    assert.deepEqual(sent(), ['star']);
    // Reads still go to the server, and over HTTP this could get there before the star
    assert.equal(await sync.answer('getStarred2', {}), null);
    assert.deepEqual(await sync.answer('unstar', { albumId: ['al-1'] }), { body: {} });
    await sockets[2].say({ id: sockets[2].sent.find(({ item }) => item).id, type: 'done' });
    assert.deepEqual(sent(), ['star', 'unstar']);
});

test('the copy also takes over if the connection is lost before it is complete', async () => {
    let isUp = true;
    const { names, seen, sockets, sync } = await start({
        files: [file('r1', 'Rock')],
        isUp: () => isUp,
    });
    await sockets[0].open();
    isUp = false;
    await sockets[0].drop();
    assert.deepEqual(await names(), ['Rock']);
    assert.deepEqual(seen.changes, [[[...TABLES, 'order'], true]]);
    // It keeps actions too
    assert.deepEqual(await sync.answer('star', { albumId: ['al-1'] }), { body: {} });
    mock.timers.tick(1000);
    await sockets[1].open();
    await sockets[1].say({ more: false, revision: 'r1', type: 'changes' });
    assert.equal(sockets[1].sent.filter(({ type }) => type === 'star').length, 1);
});

test('what waits is only sent if the IDs still mean the same after a reset', async () => {
    const items = ['al-1', 'al-2', 'al-3', 'al-4', 'ar-1'];
    const actions = items.map((item) => ({ id: item, item, type: 'unstar' }));
    const library = (ids, path, musicFolder) => {
        const next = withAlbums();
        Object.assign(next.tables, albums(...ids));
        Object.assign(next.tables.albums, { musicFolder, path });
        return { ...next, musicFolders: ['Music', 'Other'] };
    };
    // Another folder, another music folder, and one the copy didn't know
    const stored = library(['al-1', 'al-2', 'al-3'], ['a', 'b', 'c'], [0, 0, 0]);
    const replaced = library(['al-1', 'al-2', 'al-3', 'al-4'], ['a', 'x', 'c', 'd'], [0, 0, 1, 0]);
    const loading = Promise.withResolvers();
    const { seen, sockets, sync } = await start({ actions, files: [loading.promise], stored });
    const shown = async () => Object.keys((await sync.answer('userSongs', { id: items })).body);
    const sent = () => sockets[0].sent.filter(({ item }) => item).map(({ item }) => item);
    await sockets[0].open();
    assert.deepEqual(await shown(), items);
    await sockets[0].say({ type: 'reset' });
    assert.deepEqual(await shown(), []);
    loading.resolve(library(['al-4'], ['d'], [0]));
    await settle();
    // The new file can be old, and what is missing from it still on its way
    await sockets[0].say({
        more: true,
        revision: 'r0',
        tables: { genres: genres('Rock').genres },
        type: 'changes',
    });
    assert.deepEqual(await shown(), []);
    assert.deepEqual(sent(), []);
    await sockets[0].say({
        more: false,
        revision: 'r1',
        tables: { albums: replaced.tables.albums },
        type: 'changes',
    });
    assert.ok(seen.changes.at(-1)[0].includes('actions'));
    for (const id of ['al-1', 'ar-1']) await sockets[0].say({ id, type: 'done' });
    assert.deepEqual(sent(), ['al-1', 'ar-1']);
    assert.deepEqual(seen.actions, []);
});

test('a copy that the server rejected is never used again', async () => {
    let isUp = true;
    const { names, seen, sockets, sync } = await start({
        isUp: () => isUp,
        stored: withAlbums(),
    });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r2', tables: genres('Rock'), type: 'changes' });
    isUp = false;
    // The new one can't be loaded, and the old one was still going to be stored
    await sockets[0].say({ type: 'reset' });
    mock.timers.tick(10 * 60_000);
    assert.equal(seen.file, undefined);
    assert.equal(seen.written.length, 1);
    assert.equal(await names(), null);
    assert.equal(await sync.answer('star', { albumId: ['al-1'] }), null);
});

test('the stars of a new copy do not count before it has caught up', async () => {
    const withSong = () => {
        const next = withAlbums();
        Object.assign(next.tables, { songs: { id: ['tr-1'] } });
        return next;
    };
    const { sockets, sync } = await start({ files: [withSong()], stored: withSong() });
    const userSongs = async () => (await sync.answer('userSongs', { id: ['tr-1'] })).body;
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    assert.ok('tr-1' in (await userSongs()));
    await sockets[0].say({ type: 'reset' });
    assert.deepEqual(await userSongs(), {});
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    assert.ok('tr-1' in (await userSongs()));
});

test('what went over HTTP is there when the server goes away', async () => {
    let isUp = true;
    const { sockets, sync } = await start({ isUp: () => isUp, stored: withAlbums() });
    // The server is there, but not its socket
    await sockets[0].drop();
    assert.equal(await sync.answer('star', { albumId: ['al-1'] }), null);
    isUp = false;
    mock.timers.tick(1000);
    await sockets[1].drop();
    assert.deepEqual(await starred(sync), ['al-1']);
});

test('the answers of the server about songs get what it does not know yet', async () => {
    const stored = withAlbums();
    Object.assign(stored.tables, { songs: { id: ['tr-1', 'tr-2'] } });
    const { sockets, sync } = await start({ stored });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    await sync.answer('star', { id: ['tr-1', 'tr-3'] });
    await sync.answer('setRating', { id: ['tr-2'], rating: ['4'] });
    const { body } = await sync.answer('userSongs', { id: ['tr-1', 'tr-2', 'tr-3'] });
    assert.ok(body['tr-1'].starred);
    assert.deepEqual(body['tr-2'], { starred: undefined, userRating: 4 });
    // The copy doesn't know this song
    assert.equal(body['tr-3'], undefined);
});

test('they keep what the server knows better, until the copy has caught up', async () => {
    const stored = withAlbums();
    Object.assign(stored.tables, { songs: { id: ['tr-1', 'tr-2'] } });
    const { sockets, sync } = await start({ stored });
    const known = async () => (await sync.answer('userSongs', { id: ['tr-1', 'tr-2'] })).body;
    await sync.answer('setRating', { id: ['tr-1'], rating: ['4'] });
    // It can have a star by now
    assert.deepEqual(await known(), { 'tr-1': { userRating: 4 } });
    await sockets[0].open();
    await sockets[0].say({ more: true, revision: 'r2', type: 'changes' });
    assert.deepEqual(await known(), { 'tr-1': { userRating: 4 } });
    await sockets[0].say({ more: false, revision: 'r3', type: 'changes' });
    assert.deepEqual(await known(), {
        'tr-1': { starred: undefined, userRating: 4 },
        'tr-2': { starred: undefined, userRating: undefined },
    });
});

test('the copy takes over at once if the network goes away', async () => {
    let isUp = true;
    const { names, sockets, sync } = await start({ isUp: () => isUp, stored: file('r1', 'Rock') });
    // The server is there, but not its socket
    await sockets[0].drop();
    assert.equal(await names(), null);
    isUp = false;
    sync.disconnect();
    await settle();
    assert.deepEqual(await names(), ['Rock']);
});

test('the start of a song counts even if the server was told in another way', async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
    const { sockets, sync } = await start({ stored: withAlbums() });
    // The server is there, but not its socket
    await sockets[0].drop();
    assert.equal(await sync.answer('scrobble', { id: ['tr-1'], submission: ['false'] }), null);
    mock.timers.tick(1000);
    await sockets[1].open();
    await sockets[1].say({ more: false, revision: 'r1', type: 'changes' });
    await sync.answer('scrobble', { id: ['tr-1'], submission: ['true'] });
    assert.equal(sockets[1].sent.at(-1).time, 1000);
});

test('the copy does not wait long for a server that never answers', async () => {
    let isUp = true;
    const { names, sockets } = await start({ isUp: () => isUp, stored: file('r1', 'Rock') });
    await sockets[0].drop();
    assert.equal(await names(), null);
    isUp = false;
    mock.timers.tick(1000);
    mock.timers.tick(10_000);
    await settle();
    assert.equal(sockets[1].readyState, 3);
    assert.deepEqual(await names(), ['Rock']);
});

test('it connects again soon after the network was gone', async () => {
    const { sockets, sync } = await start({ isUp: false, stored: withAlbums() });
    await sockets[0].open();
    await sockets[0].say({ more: false, revision: 'r1', type: 'changes' });
    // Without waiting for a minute of silence
    sync.disconnect();
    sync.retryNow();
    assert.equal(sockets.length, 2);
    // This one doesn't get anywhere
    sync.retryNow();
    assert.equal(sockets.length, 3);
});
