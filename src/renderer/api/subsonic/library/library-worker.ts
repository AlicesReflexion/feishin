import { LibraryAnswer, LibraryParams } from '/@/renderer/api/subsonic/library/library-answers';
import { LibraryFile, TableName } from '/@/renderer/api/subsonic/library/library-data';
import {
    readActions,
    readLibrary,
    writeActions,
    writeLibrary,
} from '/@/renderer/api/subsonic/library/library-store';
import { LibrarySync } from '/@/renderer/api/subsonic/library/library-sync';

export interface LibraryServer {
    credential: string;
    id: string;
    url: string;
    username: string;
}
export type ToPage =
    | { answer: LibraryAnswer | null; error?: unknown; id: number; type: 'answer' }
    | { id: number; type: 'ping' }
    | { isLate: boolean; tables: TableName[]; type: 'change' }
    | { type: 'ready' };
export type ToWorker =
    | { endpoint: string; id: number; params: LibraryParams; type: 'ask' }
    | { id: number; isUp: boolean; type: 'pong' }
    | { server: LibraryServer; type: 'open' };

const LOAD_TIMEOUT_MS = 5 * 60_000;

// The types are those of a page
const post = (message: ToPage) => (postMessage as (message: ToPage) => void)(message);

let sync: LibrarySync;
let nextPing = 0;
const pings = new Map<number, (isUp: boolean) => void>();

const open = ({ credential, id, url, username }: LibraryServer) => {
    const address = (endpoint: string) =>
        `${url}/rest/${endpoint}?${credential}&v=1.13.0&c=Feishin&f=json`;

    sync = new LibrarySync({
        connect: () => new WebSocket(address('librarySocket').replace(/^http/, 'ws')),
        onChange: (tables, isLate) => post({ isLate, tables, type: 'change' }),
        ping: () =>
            new Promise((resolve) => {
                const id = nextPing++;
                pings.set(id, resolve);
                post({ id, type: 'ping' });
            }),
        read: () => readLibrary(id, username),
        readActions: () => readActions(id, username),
        request: async (signal) => {
            const response = await fetch(address('getLibrary'), {
                cache: 'no-store',
                signal: AbortSignal.any([signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)]),
            });
            return (await response.json()) as LibraryFile;
        },
        write: (file) => writeLibrary(id, username, file),
        writeActions: (actions) => writeActions(id, username, actions),
    });
    void sync.ready.then(() => post({ type: 'ready' }));
    addEventListener('offline', () => sync.disconnect());
    addEventListener('online', () => sync.retryNow());
};

onmessage = async ({ data: message }: MessageEvent<ToWorker>) => {
    switch (message.type) {
        case 'ask':
            try {
                const answer = await sync.answer(message.endpoint, message.params);
                post({ answer, id: message.id, type: 'answer' });
            } catch (error) {
                post({ answer: null, error, id: message.id, type: 'answer' });
            }
            break;
        case 'open':
            open(message.server);
            break;
        case 'pong':
            pings.get(message.id)?.(message.isUp);
            pings.delete(message.id);
            break;
    }
};
