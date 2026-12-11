import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useLocation } from 'react-router';

import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { Album, LibraryItem } from '/@/shared/types/domain-types';

// Uses the list item that was clicked (passed as router state) as placeholder data, so the
// header renders on the first frame while the full album (with songs) loads.
export const useAlbumDetailQuery = (albumId: string, serverId: string) => {
    const item = useLocation().state?.item as Album | undefined;

    // Memoized so detailQuery.data stays referentially stable across renders while loading
    const placeholder = useMemo(
        () =>
            item?._itemType === LibraryItem.ALBUM &&
            item.id === albumId &&
            item._serverId === serverId
                ? { ...item, songs: undefined }
                : undefined,
        [item, albumId, serverId],
    );

    return useQuery({
        ...albumQueries.detail({ query: { id: albumId }, serverId }),
        placeholderData: placeholder,
    });
};
