import { createStore, delMany, get, set } from 'idb-keyval';

import { QueuedAction } from '/@/renderer/api/subsonic/library/library-actions';
import { LibraryFile } from '/@/renderer/api/subsonic/library/library-data';

interface Copy {
    file: LibraryFile;
    username: string;
}

interface Queue {
    actions: QueuedAction[];
    username: string;
}

const store = createStore('feishin-library', 'copies');

const getQueueKey = (serverId: string) => `${serverId} actions`;

// Favorites and plays in it belong to one user
export const readLibrary = async (serverId: string, username: string) => {
    const copy = await get<Copy>(serverId, store);
    return copy?.username === username ? copy.file : undefined;
};

export const writeLibrary = (serverId: string, username: string, file: LibraryFile) =>
    set(serverId, { file, username } satisfies Copy, store);

export const readActions = async (serverId: string, username: string) => {
    const queue = await get<Queue>(getQueueKey(serverId), store);
    return queue?.username === username ? queue.actions : undefined;
};

export const writeActions = (serverId: string, username: string, actions: QueuedAction[]) =>
    set(getQueueKey(serverId), { actions, username } satisfies Queue, store);

export const deleteLibrary = (serverId: string) =>
    delMany([serverId, getQueueKey(serverId)], store);
