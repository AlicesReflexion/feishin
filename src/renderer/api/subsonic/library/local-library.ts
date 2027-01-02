import type {
    LibraryServer,
    ToPage,
    ToWorker,
} from '/@/renderer/api/subsonic/library/library-worker';

import { isAction } from '/@/renderer/api/subsonic/library/library-actions';
import {
    canAnswer,
    LibraryAnswer,
    LibraryParams,
} from '/@/renderer/api/subsonic/library/library-answers';
import { allowOffline, refreshQueries } from '/@/renderer/api/subsonic/library/library-queries';
import { deleteLibrary } from '/@/renderer/api/subsonic/library/library-store';
import { AuthState, useAuthStore } from '/@/renderer/store/auth.store';
import { logger } from '/@/renderer/utils/logger';
import { getServerUrl } from '/@/renderer/utils/normalize-server-url';
import { hasFeature } from '/@/shared/api/utils';
import { ServerListItemWithCredential } from '/@/shared/types/domain-types';
import { ServerFeature } from '/@/shared/types/features-types';

// What only the copy knows
const LOCAL = new Set([
    'composerWorks',
    'genreAlbums',
    'genrePiles',
    'ownedPieces',
    'piece',
    'pieceSearch',
    'programme',
    'relatedSong',
    'songPieces',
]);

// By server, aborted once its copy answers instead of it. There can be requests before there is a copy.
const takeOvers = new Map<string, AbortController>();

// Everything about the library happens in a worker, as this page has animations to run
class LocalLibrary {
    changes = 0;
    private readonly asked = new Map<number, (answer: LibraryAnswer | null) => void>();
    private isBroken = false;
    private isReady = false;
    private nextId = 0;
    private readonly worker = new Worker(new URL('./library-worker.ts', import.meta.url), {
        type: 'module',
    });

    constructor(
        readonly server: LibraryServer,
        private readonly ping: () => Promise<boolean>,
    ) {
        this.worker.onmessage = ({ data }: MessageEvent<ToPage>) => this.receive(data);
        this.worker.onerror = ({ message }) => {
            logger.error('The copy of the library stopped working', { error: message });
            this.isBroken = true;
            this.close();
        };
        this.send({ server, type: 'open' });
    }

    ask(endpoint: string, params: LibraryParams): Promise<LibraryAnswer | null> {
        // The server is faster than the start of the worker
        const isForServer = !isAction(endpoint) && !LOCAL.has(endpoint);
        const isEarly = !this.isReady && isForServer && navigator.onLine;
        if (this.isBroken || isEarly) return Promise.resolve(null);
        return new Promise((resolve) => {
            const id = this.nextId++;
            this.asked.set(id, resolve);
            this.send({ endpoint, id, params, type: 'ask' });
        });
    }

    close() {
        this.worker.terminate();
        for (const resolve of this.asked.values()) resolve(null);
        this.asked.clear();
    }

    private receive(message: ToPage) {
        switch (message.type) {
            case 'answer':
                if (message.error) {
                    logger.error('The copy of the library has no answer', { error: message.error });
                }
                this.asked.get(message.id)?.(message.answer);
                this.asked.delete(message.id);
                break;
            case 'change':
                this.changes++;
                if (message.names.includes('order')) {
                    takeOvers.get(this.server.id)?.abort();
                    takeOvers.delete(this.server.id);
                }
                refreshQueries(this.server.id, message.names, message.isLate);
                break;
            case 'ping':
                void this.ping()
                    .catch(() => false)
                    .then((isUp) => this.send({ id: message.id, isUp, type: 'pong' }));
                break;
            case 'ready':
                this.isReady = true;
                // The answers come from somewhere else now
                this.changes++;
                break;
        }
    }

    private send(message: ToWorker) {
        this.worker.postMessage(message);
    }
}

const libraries = new Map<string, LocalLibrary>();

const close = (serverId: string) => {
    libraries.get(serverId)?.close();
    libraries.delete(serverId);
};

type Ping = (server: ServerListItemWithCredential) => Promise<boolean>;

let ping: Ping;

const open = (server: ServerListItemWithCredential) => {
    const { credential, id, username } = server;
    const url = getServerUrl(server) ?? '';
    const opened = libraries.get(id);
    if (opened?.server.credential === credential && opened.server.url === url) return opened;
    close(id);
    const library = new LocalLibrary({ credential, id, url, username }, () => ping(server));
    libraries.set(id, library);
    return library;
};

// Not only once a page asks for it, as the network can be gone by then
const openCurrent = ({ currentServer, serverList }: AuthState) => {
    for (const server of Object.values(serverList)) {
        if (!hasFeature(server, ServerFeature.LIBRARY_SYNC)) continue;
        allowOffline(server.id);
        if (server.id === currentServer?.id && server.credential) open(server);
    }
};

// `askServer` asks a server whether it is there
export const startLibraries = (askServer: Ping) => {
    ping = askServer;
    openCurrent(useAuthStore.getState());
    useAuthStore.subscribe((state, { currentServer, serverList: before }) => {
        const { serverList } = state;
        if (serverList === before && state.currentServer === currentServer) return;
        for (const id of Object.keys(before)) {
            const server = serverList[id];
            if (server === before[id]) continue;
            // Another address can be another server
            const isOther = server?.url !== before[id].url;
            const hasLibrary = server?.credential && hasFeature(server, ServerFeature.LIBRARY_SYNC);
            if (!hasLibrary || isOther) close(id);
            if (isOther) void deleteLibrary(id).catch(() => undefined);
        }
        openCurrent(state);
    });
};

// How many there were so far
export const countLibraryChanges = (serverId?: string) =>
    libraries.get(serverId ?? '')?.changes ?? 0;

// For a request to the server that the copy could answer too, once it takes over. A play isn't one, as
// it would count twice if the server has it already.
export const getTakeOver = (endpoint: string, serverId?: string) => {
    const isPossible = canAnswer(endpoint) || (isAction(endpoint) && endpoint !== 'scrobble');
    if (!serverId || !isPossible) return undefined;
    const controller = takeOvers.get(serverId) ?? new AbortController();
    takeOvers.set(serverId, controller);
    return controller.signal;
};

// Null if the server has to be asked
export const askLibrary = async (
    server: ServerListItemWithCredential,
    endpoint: string,
    params: LibraryParams,
): Promise<LibraryAnswer | null> => {
    if (!canAnswer(endpoint) && !isAction(endpoint)) return null;

    // A list can still be loading after its server was changed or removed
    const current = useAuthStore.getState().serverList[server.id];
    if (!hasFeature(current, ServerFeature.LIBRARY_SYNC)) return null;
    if (current.credential !== server.credential) return null;
    if (getServerUrl(current) !== getServerUrl(server)) return null;
    return open(server).ask(endpoint, params);
};
