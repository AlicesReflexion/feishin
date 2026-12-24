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
    request: () => Promise<LibraryFile>;
    write: (file: LibraryFile) => Promise<void>;
}

type Message = (LibraryChanges & { type: 'changes' }) | { type: 'alive' } | { type: 'reset' };

// The server says something every 25 seconds
const SILENCE_MS = 60_000;
const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 60_000;
// The stored copy is written as a whole. Until then the server sends the changes since it again.
const WRITE_AFTER_ROWS = 1000;
const WRITE_DELAY_MS = 30_000;

// Keeps a copy of the library of one server up to date
export class LibrarySync {
    private readonly changed = new Set<TableName>();
    private data: LibraryData | null = null;
    private isLate = true;
    // The server can be reached, but not its socket. The copy would get old without anyone knowing.
    private isSocketBlocked = false;
    private readonly ready: Promise<void>;
    private retryMs = MIN_RETRY_MS;
    private retryTimer?: ReturnType<typeof setTimeout>;
    private silenceTimer?: ReturnType<typeof setTimeout>;
    private socket: null | WebSocket = null;
    private unwrittenRows = 0;
    private writeTimer?: ReturnType<typeof setTimeout>;

    constructor(private readonly host: LibraryHost) {
        this.ready = this.readCopy();
        void this.ready.then(() => this.connect());
    }

    // Null if the server has to be asked instead
    async answer(endpoint: string, params: LibraryParams): Promise<LibraryAnswer | null> {
        await this.ready;
        return this.data && !this.isSocketBlocked ? answer(this.data, endpoint, params) : null;
    }

    // Don't wait any longer to connect again
    retryNow() {
        if (this.retryTimer === undefined) return;
        clearTimeout(this.retryTimer);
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
        if (this.unwrittenRows >= WRITE_AFTER_ROWS) {
            this.writeTimer ??= setTimeout(() => this.writeCopy(), WRITE_DELAY_MS);
        }
        if (changes.more) return;
        this.reportChange();
    }

    private connect() {
        this.retryTimer = undefined;
        const socket = this.host.connect();
        this.socket = socket;
        let isOpen = false;
        let isClosed = false;
        const close = () => {
            // Closing takes a while if nobody is on the other side
            if (isClosed) return;
            isClosed = true;
            clearTimeout(this.silenceTimer);
            this.socket = null;
            this.isLate = true;
            socket.close();
            this.retryTimer = setTimeout(() => this.connect(), this.retryMs);
            this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
        };
        const listen = () => {
            clearTimeout(this.silenceTimer);
            this.silenceTimer = setTimeout(close, SILENCE_MS);
        };
        listen();
        socket.onopen = () => {
            isOpen = true;
            this.isSocketBlocked = false;
            void this.subscribe(socket).catch(close);
        };
        socket.onmessage = ({ data }) => {
            if (isClosed) return;
            listen();
            const message = JSON.parse(data) as Message;
            if (message.type === 'changes') {
                this.retryMs = MIN_RETRY_MS;
                this.apply(message);
            }
            if (message.type === 'reset')
                void this.load().then(() => this.subscribe(socket), close);
        };
        socket.onclose = ({ code }) => {
            close();
            // Also finds out if the password was changed
            if (!isOpen || code === 1008) {
                void this.host.ping().then((isUp) => {
                    if (this.socket?.readyState !== WebSocket.OPEN) this.isSocketBlocked = isUp;
                });
            }
        };
    }

    private async load() {
        const isFirst = !this.data;
        this.data = new LibraryData(await this.host.request());
        this.writeCopy();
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

    private async subscribe(socket: WebSocket) {
        if (!this.data) await this.load();
        if (socket !== this.socket) return;
        socket.send(JSON.stringify({ since: this.data!.revision, type: 'subscribe' }));
    }

    private writeCopy() {
        clearTimeout(this.writeTimer);
        this.writeTimer = undefined;
        this.unwrittenRows = 0;
        // Without a stored copy it is only loaded again the next time
        void this.host.write(this.data!.toFile()).catch(() => undefined);
    }
}
