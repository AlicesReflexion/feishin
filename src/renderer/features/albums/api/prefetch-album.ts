import type { QueryKey } from '@tanstack/react-query';

import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { queryClient } from '/@/renderer/lib/react-query';
import { useAuthStore } from '/@/renderer/store';

// What the album page is going to ask for. Whatever fails here is asked for again there. For a
// pointer that only rests on the album, that is the album itself: the server may ask Last.fm and
// MusicBrainz for the notes, which can keep a connection busy for half a minute. They come last.
export async function prefetchAlbum(id: string, isPressed: boolean) {
    const serverId = useAuthStore.getState().currentServer?.id;
    if (!serverId) return;
    const { queryKey, ...detail } = albumQueries.detail({ query: { id }, serverId });
    await queryClient.prefetchQuery({ ...detail, queryKey, retry: isWanted(queryKey) });
    if (!isPressed) return;
    const artist = queryClient.getQueryData(queryKey)?.albumArtists[0];
    if (artist?.id) {
        const { queryKey: listKey, ...list } = artistsQueries.albumArtistAlbums({
            id: artist.id,
            serverId,
        });
        void queryClient.prefetchQuery({ ...list, queryKey: listKey, retry: isWanted(listKey) });
    }
    const { queryKey: infoKey, ...info } = albumQueries.info({ query: { id }, serverId });
    void queryClient.prefetchQuery({ ...info, queryKey: infoKey, retry: isWanted(infoKey) });
}

// The default is to try forever, which only makes sense once a page is waiting for the answer
const isWanted = (queryKey: QueryKey) => () =>
    !!queryClient.getQueryCache().find({ queryKey })?.getObserversCount();
