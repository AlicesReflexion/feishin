import { LibraryAnswer, LibraryParams } from '/@/renderer/api/subsonic/library/library-answers';
import { LibraryFile, TableName } from '/@/renderer/api/subsonic/library/library-data';
import { readLibrary, writeLibrary } from '/@/renderer/api/subsonic/library/library-store';
import { LibrarySync } from '/@/renderer/api/subsonic/library/library-sync';

export interface LibraryServer {
    credential: string;
    id: string;
    url: string;
    username: string;
}
export type ToPage =
    | { answer: LibraryAnswer | null; error?: unknown; id: number; type: 'answer' }
    | { isLate: boolean; tables: TableName[]; type: 'change' }
    | { type: 'ping' };
export type ToWorker =
    | { endpoint: string; id: number; params: LibraryParams; type: 'ask' }
    | { isUp: boolean; type: 'pong' }
    | { server: LibraryServer; type: 'open' };

const LOAD_TIMEOUT_MS = 5 * 60_000;

// The types are those of a page
const post = (message: ToPage) => (postMessage as (message: ToPage) => void)(message);

let sync: LibrarySync;
let pong: PromiseWithResolvers<boolean> | undefined;

const open = ({ credential, id, url, username }: LibraryServer) => {
    const address = (endpoint: string) =>
        `${url}/rest/${endpoint}?${credential}&v=1.13.0&c=Feishin&f=json`;

    sync = new LibrarySync({
        connect: () => new WebSocket(address('librarySocket').replace(/^http/, 'ws')),
        onChange: (tables, isLate) => post({ isLate, tables, type: 'change' }),
        ping: () => {
            if (!pong) {
                pong = Promise.withResolvers();
                post({ type: 'ping' });
            }
            return pong.promise;
        },
        read: () => readLibrary(id, username),
        request: async (signal) => {
            const response = await fetch(address('getLibrary'), {
                signal: AbortSignal.any([signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)]),
            });
            return (await response.json()) as LibraryFile;
        },
        write: (file) => writeLibrary(id, username, file),
    });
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
            pong?.resolve(message.isUp);
            pong = undefined;
            break;
    }
};
