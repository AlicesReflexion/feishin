import { createStore, del, get, set } from 'idb-keyval';

import { LibraryFile } from '/@/renderer/api/subsonic/library/library-data';

interface Copy {
    file: LibraryFile;
    username: string;
}

const openStore = () => createStore('feishin-library', 'copies');

// Favorites and plays in it belong to one user
export const readLibrary = async (serverId: string, username: string) => {
    const copy = await get<Copy>(serverId, openStore());
    return copy?.username === username ? copy.file : undefined;
};

export const writeLibrary = (serverId: string, username: string, file: LibraryFile) =>
    set(serverId, { file, username } satisfies Copy, openStore());

export const deleteLibrary = (serverId: string) => del(serverId, openStore());
