import { createStore, get, promisifyRequest, set } from 'idb-keyval';

import { QueuedAction } from '/@/renderer/api/subsonic/library/library-actions';
import { LibraryFile } from '/@/renderer/api/subsonic/library/library-data';

interface Copy {
    file?: LibraryFile;
    username: string;
}

const store = createStore('feishin-library', 'copies');

// What one user did is still sent after another one was here
const getQueueKey = (serverId: string, username: string) => `${serverId} actions ${username}`;

// Favorites and plays in it belong to one user
export const readLibrary = async (serverId: string, username: string) => {
    const copy = await get<Copy>(serverId, store);
    return copy?.username === username ? copy.file : undefined;
};

export const writeLibrary = (serverId: string, username: string, file?: LibraryFile) =>
    set(serverId, { file, username } satisfies Copy, store);

export const readActions = (serverId: string, username: string) =>
    get<QueuedAction[]>(getQueueKey(serverId, username), store);

export const writeActions = (serverId: string, username: string, actions: QueuedAction[]) =>
    set(getQueueKey(serverId, username), actions, store);

// All of its keys
export const deleteLibrary = (serverId: string) =>
    store('readwrite', (all) =>
        promisifyRequest(all.delete(IDBKeyRange.bound(serverId, `${serverId}\uffff`))),
    );
