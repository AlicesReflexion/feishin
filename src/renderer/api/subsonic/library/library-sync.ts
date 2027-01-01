import {
    ActionQueue,
    ActionReply,
    isAction,
    LibraryAction,
    QueuedAction,
    toActions,
    toSongFields,
} from '/@/renderer/api/subsonic/library/library-actions';
import {
    answer,
    LibraryAnswer,
    LibraryParams,
} from '/@/renderer/api/subsonic/library/library-answers';
import {
    LibraryChanges,
    LibraryData,
    LibraryFile,
    TableName,
} from '/@/renderer/api/subsonic/library/library-data';

// A table, or something else that makes what a page shows out of date:
// `actions`: the server didn't have all actions of the user until now
// `order`: the copy answers instead of the server, and sorts some lists in another way
export type ChangeName = 'actions' | 'order' | TableName;

// What it needs from the outside, so tests can run without a server
export interface LibraryHost {
    connect: () => WebSocket;
    // `isLate` if it happened while there was no connection
    onChange: (names: ChangeName[], isLate: boolean) => void;
    // Whether the server answers normal requests
    ping: () => Promise<boolean>;
    read: () => Promise<LibraryFile | undefined>;
    readActions: () => Promise<QueuedAction[] | undefined>;
    request: (signal: AbortSignal) => Promise<LibraryFile>;
    // Nothing if there is none anymore
    write: (file?: LibraryFile) => Promise<void>;
    writeActions: (actions: QueuedAction[]) => Promise<void>;
}

type Message =
    ActionReply | (LibraryChanges & { type: 'changes' }) | { type: 'alive' } | { type: 'reset' };

const CONNECT_MS = 10_000;
// The server says something every 25 seconds
const SILENCE_MS = 60_000;
const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 60_000;
// The stored copy is written as a whole, many megabytes, so not after every song. Until then the
// server sends the changes since it again.
const WRITE_DELAY_MS = 10 * 60_000;
// Or once a scan is over
const MANY_ROWS = 1000;
const WRITE_DELAY_AFTER_MANY_MS = 30_000;

// Added after the first version
const NEWER_TABLES: TableName[] = ['composers', 'performances', 'pieces', 'relations'];

// Keeps a copy of the library of one server up to date
export class LibrarySync {
    // The stored copy is there, or it is clear that there is none
    readonly ready: Promise<void>;
    private readonly changed = new Set<ChangeName>();
    private checks = 0;
    private close?: () => void;
    private data: LibraryData | null = null;
    // The server is there, but what it says about changes doesn't get here, or the copy is of no use
    // to it anymore. The server answers until that is over.
    private isBehind = false;
    // Changes come in over this connection
    private isFollowing = false;
    private isLate = true;
    // Without storage they are lost with the app, but still sent
    private readonly queue = new ActionQueue(
        (actions) => void this.host.writeActions(actions).catch(() => undefined),
        () => {
            const names: ChangeName[] = ['actions', 'userAlbums', 'userArtists', 'userSongs'];
            const isCatchingUp = !this.isFollowing || this.changed.size > 0;
            if (!isCatchingUp) this.host.onChange(names, true);
            // Together with the rest, once the copy has it
            else for (const name of names) this.changed.add(name);
        },
    );
    // Where the items of the waiting actions were before a reset. Kept until the new copy has caught
    // up, as something can be missing from it before that.
    private replaced: Map<string, string | undefined> | null = null;
    private retryMs = MIN_RETRY_MS;
    private retryTimer?: ReturnType<typeof setTimeout>;
    private silenceTimer?: ReturnType<typeof setTimeout>;
    private unwrittenRows = 0;
    private writeTimer?: ReturnType<typeof setTimeout>;

    constructor(private readonly host: LibraryHost) {
        this.ready = this.readCopy();
        void this.ready.then(() => this.connect());
    }

    // Null if the server has to be asked instead
    async answer(endpoint: string, params: LibraryParams): Promise<LibraryAnswer | null> {
        await this.ready;
        if (isAction(endpoint)) {
            return this.act(toActions(endpoint, params)) ? { body: {} } : null;
        }
        // Until the copy has caught up, the server knows better about everything but these
        if (endpoint === 'userSongs' && this.isLate) {
            const body: LibraryAnswer['body'] = {};
            // After a reset, the IDs could mean something else
            for (const action of this.replaced ? [] : this.queue.actions) {
                body[action.item] = Object.assign(body[action.item] ?? {}, toSongFields(action));
            }
            return { body };
        }
        return this.data && !this.isBehind ? answer(this.data, endpoint, params) : null;
    }

    // The network is gone, which the socket only finds out much later
    disconnect() {
        this.close?.();
        // Even if there was no connection, the server could still be there
        void this.checkServer();
    }

    // The network is back, or another one, where the old connection may be dead
    retryNow() {
        this.close?.();
        // The new connection finds out by itself whether the server is there
        this.checks++;
        if (this.retryTimer === undefined) return;
        clearTimeout(this.retryTimer);
        this.retryMs = MIN_RETRY_MS;
        this.connect();
    }

    // Nobody has to wait for the server, as the queue doesn't lose any. False if it has to be told in
    // another way.
    private act(actions: LibraryAction[]): boolean {
        const dated = actions.map((action) => this.queue.fromStart(action));
        // An older one can already be on its way over the socket, and must stay before these
        const isQueued = this.queue.isConnected || (this.data !== null && !this.isBehind);
        if (isQueued) this.queue.add(dated);
        else this.queue.drop(dated);
        // Also what goes another way, as the copy can take over before it hears about it
        if (this.data) this.showActions(this.data, dated);
        return isQueued;
    }

    private apply(changes: LibraryChanges) {
        if (!this.data) return;
        for (const name of this.data.apply(changes)) this.changed.add(name);
        if (!this.replaced) this.showActions(this.data);
        for (const columns of Object.values(changes.tables ?? {})) {
            this.unwrittenRows += columns?.id.length ?? 0;
        }
        for (const ids of Object.values(changes.removed ?? {})) {
            this.unwrittenRows += ids?.length ?? 0;
        }
        if (this.unwrittenRows >= MANY_ROWS) {
            clearTimeout(this.writeTimer);
            this.writeTimer = setTimeout(() => this.writeCopy(), WRITE_DELAY_AFTER_MANY_MS);
        } else if (this.unwrittenRows) {
            this.writeTimer ??= setTimeout(() => this.writeCopy(), WRITE_DELAY_MS);
        }
        if (changes.more) return;
        if (this.isBehind) this.takeOver();
        this.reportChange();
    }

    private async checkServer() {
        const check = ++this.checks;
        const isUp = await this.host.ping();
        // A later check or connection knows better
        if (this.isFollowing || this.checks !== check) return;
        if (isUp) this.fallBehind();
        else if (this.data) {
            if (this.isBehind) {
                this.takeOver();
                // The server can have shown something newer than the copy, like how many there are
                for (const name of Object.keys(this.data.tables))
                    this.changed.add(name as TableName);
            }
            // There are no changes to wait for
            if (this.changed.size) this.host.onChange([...this.changed], true);
            this.changed.clear();
        }
    }

    private connect() {
        this.retryTimer = undefined;
        const socket = this.host.connect();
        const controller = new AbortController();
        const { signal } = controller;
        let wasReset = false;
        const close = () => {
            // Closing takes a while if nobody is on the other side
            if (signal.aborted) return;
            controller.abort();
            clearTimeout(this.silenceTimer);
            this.queue.disconnect();
            socket.close();
            if (!this.isFollowing) void this.checkServer();
            this.isFollowing = false;
            this.isLate = true;
            this.retryTimer = setTimeout(() => this.connect(), this.retryMs);
            this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
        };
        this.close = close;
        const listen = () => {
            clearTimeout(this.silenceTimer);
            this.silenceTimer = setTimeout(close, SILENCE_MS);
        };
        const subscribe = async () => {
            if (!this.data) await this.load(signal);
            if (signal.aborted) return;
            socket.send(JSON.stringify({ since: this.data!.revision, type: 'subscribe' }));
        };
        this.silenceTimer = setTimeout(close, CONNECT_MS);
        socket.onopen = () => {
            listen();
            this.checks++;
            void subscribe().catch(close);
        };
        socket.onmessage = ({ data }) => {
            if (signal.aborted) return;
            listen();
            const message = JSON.parse(data) as Message;
            if (message.type === 'changes') {
                this.isFollowing = true;
                wasReset = false;
                this.retryMs = MIN_RETRY_MS;
                this.apply(message);
                // Not earlier, as the server can have another library now, with the same IDs
                if (!this.replaced && !this.queue.isConnected) {
                    this.queue.connect((action) => socket.send(JSON.stringify(action)));
                }
            }
            if (message.type === 'done' || message.type === 'failed') this.queue.settle(message);
            if (message.type === 'reset') {
                this.isFollowing = false;
                this.isLate = true;
                this.fallBehind();
                this.queue.disconnect();
                const old = this.data;
                if (old) {
                    this.replaced ??= new Map(
                        this.queue.actions.map(({ item }) => [item, old.getPath(item)]),
                    );
                }
                // The server can have another library now, so not even without it
                this.data = null;
                this.writeCopy();
                // It doesn't like the new file either. Wait before the next one.
                if (wasReset) return close();
                wasReset = true;
                void subscribe().catch(close);
            }
        };
        socket.onclose = ({ code }) => {
            // The password was changed, which a request finds out too
            if (code === 1008) this.isFollowing = false;
            close();
        };
    }

    // What the copy has answered so far can be wrong too
    private fallBehind() {
        if (!this.data || this.isBehind) return;
        this.isBehind = true;
        this.host.onChange(Object.keys(this.data.tables) as TableName[], true);
    }

    private async load(signal: AbortSignal) {
        const file = await this.host.request(signal);
        // The next connection loads its own, and that can already be here
        if (signal.aborted) return;
        // Older servers don't have them
        for (const name of NEWER_TABLES) file.tables[name] ??= { id: [] };
        this.data = new LibraryData(file);
        // It answers once it has caught up, or the server is gone
        this.isBehind = true;
        // Anything can have changed since the last file, or since the server answered
        for (const name of Object.keys(this.data.tables)) this.changed.add(name as TableName);
        if (!this.replaced) this.showActions(this.data);
        this.writeCopy(file);
    }

    private async readCopy() {
        this.queue.actions = (await this.host.readActions().catch(() => undefined)) ?? [];
        try {
            const file = await this.host.read();
            // One from before there were these would never get those the server has already
            if (!file || NEWER_TABLES.some((name) => !file.tables[name])) return;
            this.data = new LibraryData(file);
            this.takeOver();
            this.showActions(this.data);
        } catch {
            // Loads it from the server then
        }
    }

    private reportChange() {
        const { isLate } = this;
        this.isLate = false;
        if (!this.changed.size) return;
        this.host.onChange([...this.changed], isLate);
        this.changed.clear();
    }

    // What the server doesn't know yet. Plays only count once it does.
    private showActions(data: LibraryData, actions: LibraryAction[] = this.queue.actions) {
        for (const action of actions) {
            if (action.type === 'star') data.setUser(action.item, { starred: action.time });
            if (action.type === 'unstar') data.setUser(action.item, { starred: null });
            if (action.type === 'rate') data.setUser(action.item, { rating: action.rating });
        }
    }

    // The copy answers instead of the server from now on
    private takeOver() {
        this.isBehind = false;
        this.changed.add('order');
        const { data, replaced } = this;
        if (!data || !replaced) return;
        this.replaced = null;
        const isSame = (item: string) => {
            const path = replaced.get(item);
            return path !== undefined && path === data.getPath(item);
        };
        // Playlists can show the ones that are dropped
        if (this.queue.keep(isSame)) this.changed.add('actions');
        this.showActions(data);
    }

    private writeCopy(file = this.data?.toFile()) {
        clearTimeout(this.writeTimer);
        this.writeTimer = undefined;
        this.unwrittenRows = 0;
        // Without a stored copy it is only loaded again the next time
        void this.host.write(file).catch(() => undefined);
    }
}
