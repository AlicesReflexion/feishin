import type { Query, QueryKey } from '@tanstack/react-query';

import { ChangeName } from '/@/renderer/api/subsonic/library/library-sync';
import { eventEmitter } from '/@/renderer/events/event-emitter';
import { queryClient } from '/@/renderer/lib/react-query';
import { AlbumListSort } from '/@/shared/types/domain-types';

const RESOURCES = new Set([
    'albumArtists',
    'albums',
    'artists',
    'classical',
    'genres',
    'home',
    'roles',
    'search',
    'songs',
]);
// These come from the server, and Last.fm behind it
const REMOTE = new Set([
    'albumRadio',
    'artistRadio',
    'info',
    'pieceDescription',
    'pieceMovements',
    'pieceOpenings',
    'randomSongList',
    'topSongs',
]);
// Shown on a page about one thing, so nothing in there changes its place
const DETAILS = new Set(['composer', 'detail', 'favoriteSongs', 'piece']);
// Only the pages about classical music show what is in them
const CLASSICAL = new Set<ChangeName>(['composers', 'performances', 'pieces']);
const BY_PLAYS = new Set<unknown>([AlbumListSort.PLAY_COUNT, AlbumListSort.RECENTLY_PLAYED]);

const MAX_RETRY_MS = 5000;

const getSort = (part: unknown) => (part as undefined | { sortBy?: string })?.sortBy;
const isOfFavorites = (part: unknown) =>
    Boolean((part as undefined | { favorite?: boolean })?.favorite);
// They come from the server. Not worth a request after every song.
const isPlaylist = ([, resource, kind]: QueryKey) =>
    resource === 'playlists' && kind === 'songList';
const isClassical = ([, resource]: QueryKey) => resource === 'classical';
const isRandom = (part: unknown) => part === 'random' || getSort(part) === 'random';

// Where something shows up. What the other tables change can be anywhere.
const AFFECTED: Partial<Record<ChangeName, (queryKey: QueryKey) => boolean>> = {
    actions: isPlaylist,
    composers: isClassical,
    // The server has no answer at all for classical music
    order: (queryKey) =>
        isClassical(queryKey) ||
        (queryKey[2] !== 'count' && !DETAILS.has(queryKey[2] as string) && !isPlaylist(queryKey)),
    performances: isClassical,
    pieces: isClassical,
    userAlbums: ([, resource, kind]) =>
        ['albums', 'home', 'search'].includes(resource as string) ||
        (resource === 'albumArtists' && kind === 'detail') ||
        kind === 'composer' ||
        kind === 'piece',
    userArtists: ([, resource]) =>
        ['albumArtists', 'artists', 'classical', 'search'].includes(resource as string),
    userSongs: ([, resource, kind, ...rest]) =>
        ['home', 'search'].includes(resource as string) ||
        // How many there are only changes for favorites, and is a lot to count
        (resource === 'songs' && (kind !== 'count' || rest.some(isOfFavorites))) ||
        kind === 'favoriteSongs' ||
        kind === 'piece' ||
        (resource === 'albums' &&
            (kind === 'detail' ||
                kind === 'songs' ||
                rest.some((part) => BY_PLAYS.has(getSort(part))))),
};

// Without a network, react-query wouldn't ask for what the copy has, or not again after the server
// failed. Others still wait for it, as some take a failure for an answer.
export const allowOffline = (serverId: string) => {
    for (const resource of RESOURCES) {
        queryClient.setQueryDefaults([serverId, resource], {
            networkMode: 'always',
            refetchOnReconnect: true,
            // The copy can have the answer at any time
            retryDelay: (count: number) => Math.min(1000 * 2 ** count, MAX_RETRY_MS),
        });
    }
    // Stars, ratings and plays wait in the queue, not in the page. The copy can also refresh a list.
    for (const key of ['item-list-refresh', 'scrobble']) {
        queryClient.setMutationDefaults([key], { networkMode: 'offlineFirst' });
    }
    // One after the other, as the retry of an older one must not come after a newer one. Those that
    // wait for another one would also wait for the network if they weren't always allowed.
    for (const id of ['set-favorite', 'set-rating']) {
        queryClient.setMutationDefaults([id], { networkMode: 'always', scope: { id } });
    }
};

// After a change of the library, whoever made it
export const refreshQueries = (serverId: string, all: ChangeName[], isLate: boolean) => {
    // No list shows them, and new ones come in for days
    const names = all.filter((name) => name !== 'relations');
    if (!names.length) return;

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

    // Lists don't move under the pointer because a song was played or got a star. They are up to
    // date the next time they are opened, and tables once they are scrolled.
    const isOnlyUser = !isLate && names.every((name) => name.startsWith('user'));
    void queryClient.invalidateQueries({ predicate: isAffected, refetchType: 'none' });
    void queryClient.refetchQueries(
        {
            predicate: (query) =>
                isAffected(query) && (!isOnlyUser || DETAILS.has(query.queryKey[2] as string)),
            type: 'active',
        },
        // What is still loading gets its answer from the copy too
        { cancelRefetch: !names.includes('order') },
    );
    // Tables put their pages together themselves
    const isInTables = !isOnlyUser && !names.every((name) => CLASSICAL.has(name));
    if (isInTables) eventEmitter.emit('LIBRARY_CHANGE', { serverId });
};
