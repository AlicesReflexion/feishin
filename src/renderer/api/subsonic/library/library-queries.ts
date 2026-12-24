import type { Query } from '@tanstack/react-query';

import { TableName } from '/@/renderer/api/subsonic/library/library-data';
import { queryClient } from '/@/renderer/lib/react-query';

const RESOURCES = new Set([
    'albumArtists',
    'albums',
    'artists',
    'genres',
    'home',
    'roles',
    'search',
    'songs',
]);
// These come from the server, and Last.fm behind it
const REMOTE = new Set(['albumRadio', 'artistRadio', 'info', 'randomSongList', 'topSongs']);
// Shown on a page about one thing, so nothing in there changes its place
const DETAILS = new Set(['detail', 'favoriteSongs']);
const USER_TABLES = new Set<TableName>(['userAlbums', 'userArtists', 'userSongs']);

const isRandom = (part: unknown) =>
    part === 'random' || (part as undefined | { sortBy?: string })?.sortBy === 'random';

// After a change of the library, whoever made it
export const refreshQueries = (serverId: string, tables: TableName[], isLate: boolean) => {
    const isLocal = ({ queryKey: [id, resource, kind, ...rest] }: Query) =>
        id === serverId &&
        RESOURCES.has(resource as string) &&
        !REMOTE.has(kind as string) &&
        ![kind, ...rest].some(isRandom);

    // Lists don't move under the pointer because a song was played or got a star. They are up to
    // date the next time they are opened.
    const isOnlyUser = !isLate && tables.every((name) => USER_TABLES.has(name));
    void queryClient.invalidateQueries({ predicate: isLocal, refetchType: 'none' });
    void queryClient.refetchQueries({
        predicate: (query) =>
            isLocal(query) && (!isOnlyUser || DETAILS.has(query.queryKey[2] as string)),
        type: 'active',
    });
};
