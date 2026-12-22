import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { queryClient } from '/@/renderer/lib/react-query';
import { useAuthStore } from '/@/renderer/store';

// Everything the album page is going to ask for. Whatever fails here is asked for again there.
export async function prefetchAlbum(id: string) {
    const serverId = useAuthStore.getState().currentServer?.id;
    if (!serverId) return;
    void queryClient.prefetchQuery(albumQueries.info({ query: { id }, serverId }));
    const { queryKey, ...detail } = albumQueries.detail({ query: { id }, serverId });
    await queryClient.prefetchQuery({ ...detail, queryKey });
    const artist = queryClient.getQueryData(queryKey)?.albumArtists[0];
    if (!artist?.id) return;
    void queryClient.prefetchQuery(artistsQueries.albumArtistAlbums({ id: artist.id, serverId }));
}
