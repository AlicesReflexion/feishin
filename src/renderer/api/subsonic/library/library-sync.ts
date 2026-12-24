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

// What it needs from the outside, so tests can run without a server
export interface LibraryHost {
    connect: () => WebSocket;
    // `isLate` if it happened while there was no connection
    onChange: (tables: TableName[], isLate: boolean) => void;
    // Whether the server answers normal requests
    ping: () => Promise<boolean>;
    read: () => Promise<LibraryFile | undefined>;
    request: (signal: AbortSignal) => Promise<LibraryFile>;
    write: (file: LibraryFile) => Promise<void>;
}

type Message = (LibraryChanges & { type: 'changes' }) | { type: 'alive' } | { type: 'reset' };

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

// Keeps a copy of the library of one server up to date
export class LibrarySync {
    private readonly changed = new Set<TableName>();
    private checks = 0;
    private data: LibraryData | null = null;
    // The server is there, but what it says about changes doesn't get here, or the copy is of no use
    // to it anymore. The server answers until that is over.
    private isBehind = false;
    // Changes come in over this connection
    private isFollowing = false;
    private isLate = true;
    private readonly ready: Promise<void>;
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
        return this.data && !this.isBehind ? answer(this.data, endpoint, params) : null;
    }

    // Don't wait any longer to connect again
    retryNow() {
        if (this.retryTimer === undefined) return;
        clearTimeout(this.retryTimer);
        this.retryMs = MIN_RETRY_MS;
        this.connect();
    }

    private apply(changes: LibraryChanges) {
        if (!this.data) return;
        for (const name of this.data.apply(changes)) this.changed.add(name);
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
        this.isBehind = false;
        this.reportChange();
    }

    private async checkServer() {
        const check = ++this.checks;
        const isUp = await this.host.ping();
        // A later check or connection knows better
        if (this.isFollowing || this.checks !== check) return;
        if (isUp) this.fallBehind();
        else this.isBehind = false;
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
            socket.close();
            if (!this.isFollowing) void this.checkServer();
            this.isFollowing = false;
            this.isLate = true;
            this.retryTimer = setTimeout(() => this.connect(), this.retryMs);
            this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
        };
        const listen = () => {
            clearTimeout(this.silenceTimer);
            this.silenceTimer = setTimeout(close, SILENCE_MS);
        };
        const subscribe = async (isReset = false) => {
            if (!this.data || isReset) await this.load(signal);
            if (signal.aborted) return;
            socket.send(JSON.stringify({ since: this.data!.revision, type: 'subscribe' }));
        };
        listen();
        socket.onopen = () => {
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
            }
            if (message.type === 'reset') {
                this.isFollowing = false;
                this.fallBehind();
                // It doesn't like the new file either. Wait before the next one.
                if (wasReset) return close();
                wasReset = true;
                void subscribe(true).catch(close);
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
        const isFirst = !this.data;
        const file = await this.host.request(signal);
        // The next connection loads its own, and that can already be here
        if (signal.aborted) return;
        this.data = new LibraryData(file);
        this.isBehind = false;
        this.writeCopy(file);
        // What came from the server before is just as new
        if (isFirst) return;
        for (const name of Object.keys(this.data.tables)) this.changed.add(name as TableName);
    }

    private async readCopy() {
        try {
            const file = await this.host.read();
            if (file) this.data = new LibraryData(file);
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

    private writeCopy(file = this.data!.toFile()) {
        clearTimeout(this.writeTimer);
        this.writeTimer = undefined;
        this.unwrittenRows = 0;
        // Without a stored copy it is only loaded again the next time
        void this.host.write(file).catch(() => undefined);
    }
}
