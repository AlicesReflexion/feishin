import { UseSuspenseQueryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { useInfiniteGrid } from '/@/renderer/components/item-list/helpers/use-infinite-grid';
import { ItemGridList } from '/@/renderer/components/item-list/item-grid-list/item-grid-list';
import { ItemListGridComponentProps } from '/@/renderer/components/item-list/types';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { useGeneralSettings } from '/@/renderer/store';
import {
    AlbumArtistListQuery,
    AlbumArtistListSort,
    LibraryItem,
    SortOrder,
} from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

const DEFAULT_QUERY: Omit<AlbumArtistListQuery, 'limit' | 'startIndex'> = {
    sortBy: AlbumArtistListSort.NAME,
    sortOrder: SortOrder.ASC,
};

interface AlbumArtistListInfiniteGridProps extends ItemListGridComponentProps<AlbumArtistListQuery> {}

export const AlbumArtistListInfiniteGrid = ({
    gap = 'md',
    itemsPerPage = 100,
    itemsPerRow,
    query = DEFAULT_QUERY,
    saveScrollOffset = true,
    serverId,
    size,
}: AlbumArtistListInfiniteGridProps) => {
    const listCountQuery = artistsQueries.albumArtistListCount({
        query: { ...query, limit: itemsPerPage },
        serverId: serverId,
    }) as UseSuspenseQueryOptions<number, Error, number, readonly unknown[]>;

    const pageQuery = useCallback(
        (page: number) =>
            artistsQueries.albumArtistList({
                query: { ...query, limit: itemsPerPage, startIndex: page * itemsPerPage },
                serverId,
            }),
        [itemsPerPage, query, serverId],
    );

    const grid = useInfiniteGrid({
        eventKey: ItemListKey.ALBUM_ARTIST,
        itemsPerPage,
        listCountQuery,
        pageQuery,
        saveScrollOffset,
    });

    const rows = useGridRows(LibraryItem.ALBUM_ARTIST, ItemListKey.ALBUM_ARTIST, size);
    const { enableGridMultiSelect } = useGeneralSettings();

    return (
        <ItemGridList
            {...grid}
            enableMultiSelect={enableGridMultiSelect}
            gap={gap}
            itemsPerRow={itemsPerRow}
            itemType={LibraryItem.ALBUM_ARTIST}
            rows={rows}
            size={size}
        />
    );
};
