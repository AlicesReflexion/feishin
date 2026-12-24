import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { queryClient } from '/@/renderer/lib/react-query';
import { useAuthStore } from '/@/renderer/store';

// Only the album itself. The album page asks for the rest behind it, and calls that off when it is
// closed: the server may ask Last.fm and MusicBrainz for the notes, which can keep a connection busy
// for half a minute.
export function prefetchAlbum(id: string) {
    const serverId = useAuthStore.getState().currentServer?.id;
    if (!serverId) return;
    const { queryKey, ...detail } = albumQueries.detail({ query: { id }, serverId });
    void queryClient.prefetchQuery({
        ...detail,
        queryKey,
        // The default is to try forever, which only makes sense once a page is waiting for it
        retry: () => !!queryClient.getQueryCache().find({ queryKey })?.getObserversCount(),
    });
}
