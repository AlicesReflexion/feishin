import type { Query, QueryKey } from '@tanstack/react-query';

import { ChangeName } from '/@/renderer/api/subsonic/library/library-sync';
import { eventEmitter } from '/@/renderer/events/event-emitter';
import { queryClient } from '/@/renderer/lib/react-query';
import { AlbumListSort } from '/@/shared/types/domain-types';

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
const BY_PLAYS = new Set<unknown>([AlbumListSort.PLAY_COUNT, AlbumListSort.RECENTLY_PLAYED]);

const getSort = (part: unknown) => (part as undefined | { sortBy?: string })?.sortBy;
const isOfFavorites = (part: unknown) =>
    Boolean((part as undefined | { favorite?: boolean })?.favorite);
// They come from the server. Not worth a request after every song.
const isPlaylist = ([, resource, kind]: QueryKey) =>
    resource === 'playlists' && kind === 'songList';
const isRandom = (part: unknown) => part === 'random' || getSort(part) === 'random';

// Where something shows up. What the other tables change can be anywhere.
const AFFECTED: Partial<Record<ChangeName, (queryKey: QueryKey) => boolean>> = {
    actions: isPlaylist,
    order: (queryKey) =>
        queryKey[2] !== 'count' && !DETAILS.has(queryKey[2] as string) && !isPlaylist(queryKey),
    userAlbums: ([, resource, kind]) =>
        ['albums', 'home', 'search'].includes(resource as string) ||
        (resource === 'albumArtists' && kind === 'detail'),
    userArtists: ([, resource]) =>
        ['albumArtists', 'artists', 'search'].includes(resource as string),
    userSongs: ([, resource, kind, ...rest]) =>
        ['home', 'search'].includes(resource as string) ||
        // How many there are only changes for favorites, and is a lot to count
        (resource === 'songs' && (kind !== 'count' || rest.some(isOfFavorites))) ||
        kind === 'favoriteSongs' ||
        (resource === 'albums' &&
            (kind === 'detail' ||
                kind === 'songs' ||
                rest.some((part) => BY_PLAYS.has(getSort(part))))),
};

// Without a network, react-query doesn't even ask for what the copy has. Others still wait for it, as
// some take a failure for an answer.
export const allowOffline = (serverId: string) => {
    for (const resource of RESOURCES) {
        queryClient.setQueryDefaults([serverId, resource], { networkMode: 'offlineFirst' });
    }
    // Stars, ratings and plays wait in the queue, not in the page. The copy can also refresh a list.
    for (const key of ['item-list-refresh', 'set-favorite', 'set-rating', 'scrobble']) {
        queryClient.setMutationDefaults([key], { networkMode: 'offlineFirst' });
    }
};

// After a change of the library, whoever made it
export const refreshQueries = (serverId: string, names: ChangeName[], isLate: boolean) => {
    const isAffected = ({ queryKey }: Query) => {
        const [id, resource, kind, ...rest] = queryKey;
        return (
            id === serverId &&
            (RESOURCES.has(resource as string) || isPlaylist(queryKey)) &&
            !REMOTE.has(kind as string) &&
            ![kind, ...rest].some(isRandom) &&
            names.some((name) => AFFECTED[name]?.(queryKey) ?? !isPlaylist(queryKey))
        );
    };

    // What still waits for the server can have it from the copy now. Without data, react-query would
    // go on with the old request, which can be paused until the network is back.
    if (names.includes('order')) {
        const waiting = queryClient.getQueryCache().findAll({
            predicate: ({ queryKey: [, resource, kind], state }) =>
                state.data === undefined &&
                state.fetchStatus !== 'idle' &&
                RESOURCES.has(resource as string) &&
                !REMOTE.has(kind as string),
            queryKey: [serverId],
        });
        for (const query of waiting) {
            void query.cancel({ silent: true });
            void query.fetch().catch(() => undefined);
        }
    }

    // Lists don't move under the pointer because a song was played or got a star. They are up to
    // date the next time they are opened, and tables once they are scrolled.
    const isOnlyUser = !isLate && names.every((name) => name.startsWith('user'));
    void queryClient.invalidateQueries({ predicate: isAffected, refetchType: 'none' });
    void queryClient.refetchQueries({
        predicate: (query) =>
            isAffected(query) && (!isOnlyUser || DETAILS.has(query.queryKey[2] as string)),
        type: 'active',
    });
    // Tables put their pages together themselves
    if (!isOnlyUser) eventEmitter.emit('LIBRARY_CHANGE', { serverId });
};
