import { UseSuspenseQueryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { useInfiniteGrid } from '/@/renderer/components/item-list/helpers/use-infinite-grid';
import { ItemGridList } from '/@/renderer/components/item-list/item-grid-list/item-grid-list';
import { ItemListGridComponentProps } from '/@/renderer/components/item-list/types';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { useGeneralSettings } from '/@/renderer/store';
import {
    ArtistListQuery,
    ArtistListSort,
    LibraryItem,
    SortOrder,
} from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

const DEFAULT_QUERY: Omit<ArtistListQuery, 'limit' | 'startIndex'> = {
    sortBy: ArtistListSort.NAME,
    sortOrder: SortOrder.ASC,
};

interface ArtistListInfiniteGridProps extends ItemListGridComponentProps<ArtistListQuery> {}

export const ArtistListInfiniteGrid = ({
    gap = 'md',
    itemsPerPage = 100,
    itemsPerRow,
    query = DEFAULT_QUERY,
    saveScrollOffset = true,
    serverId,
    size,
}: ArtistListInfiniteGridProps) => {
    const listCountQuery = artistsQueries.artistListCount({
        query: { ...query, limit: itemsPerPage },
        serverId: serverId,
    }) as UseSuspenseQueryOptions<number, Error, number, readonly unknown[]>;

    const pageQuery = useCallback(
        (page: number) =>
            artistsQueries.artistList({
                query: { ...query, limit: itemsPerPage, startIndex: page * itemsPerPage },
                serverId,
            }),
        [itemsPerPage, query, serverId],
    );

    const grid = useInfiniteGrid({
        eventKey: ItemListKey.ARTIST,
        itemsPerPage,
        listCountQuery,
        pageQuery,
        saveScrollOffset,
    });

    const rows = useGridRows(LibraryItem.ARTIST, ItemListKey.ARTIST, size);
    const { enableGridMultiSelect } = useGeneralSettings();

    return (
        <ItemGridList
            {...grid}
            enableMultiSelect={enableGridMultiSelect}
            gap={gap}
            itemsPerRow={itemsPerRow}
            itemType={LibraryItem.ARTIST}
            rows={rows}
            size={size}
        />
    );
};
