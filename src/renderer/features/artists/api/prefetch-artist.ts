import type { QueryKey } from '@tanstack/react-query';

import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import { queryClient } from '/@/renderer/lib/react-query';
import { useAuthStore } from '/@/renderer/store';

// What the artist page needs to show its records, which is one request on Subsonic. Resolves once
// it is there, or has failed. Older data will do, as the page brings it up to date.
export async function prefetchArtist(id: string) {
    const serverId = useAuthStore.getState().currentServer?.id;
    if (!serverId) return;
    // As often as the page itself, but only once it is waiting for it
    const retry = (queryKey: QueryKey) => (count: number) =>
        count < 2 && !!queryClient.getQueryCache().find({ queryKey })?.getObserversCount();
    const detail = artistsQueries.albumArtistDetail({ query: { id }, serverId });
    const albums = artistsQueries.albumArtistAlbums({ id, serverId });
    await Promise.allSettled([
        queryClient.ensureQueryData({ ...detail, retry: retry(detail.queryKey) }),
        queryClient.ensureQueryData({ ...albums, retry: retry(albums.queryKey) }),
        queryClient.ensureQueryData(classicalQueries.composer(serverId, id)),
    ]);
}
