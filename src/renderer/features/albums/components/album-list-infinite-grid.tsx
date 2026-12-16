import { UseSuspenseQueryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { useInfiniteGrid } from '/@/renderer/components/item-list/helpers/use-infinite-grid';
import { ItemGridList } from '/@/renderer/components/item-list/item-grid-list/item-grid-list';
import { ItemListGridComponentProps } from '/@/renderer/components/item-list/types';
import { useListContext } from '/@/renderer/context/list-context';
import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { useGeneralSettings } from '/@/renderer/store';
import {
    AlbumListQuery,
    AlbumListSort,
    LibraryItem,
    SortOrder,
} from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

const DEFAULT_QUERY: Omit<AlbumListQuery, 'limit' | 'startIndex'> = {
    sortBy: AlbumListSort.NAME,
    sortOrder: SortOrder.ASC,
};

interface AlbumListInfiniteGridProps extends ItemListGridComponentProps<AlbumListQuery> {}

export const AlbumListInfiniteGrid = ({
    gap = 'md',
    itemsPerPage = 100,
    itemsPerRow,
    query = DEFAULT_QUERY,
    saveScrollOffset = true,
    serverId,
    size,
}: AlbumListInfiniteGridProps) => {
    const listCountQuery = albumQueries.listCount({
        query: { ...query, limit: itemsPerPage },
        serverId: serverId,
    }) as UseSuspenseQueryOptions<number, Error, number, readonly unknown[]>;

    const { pageKey } = useListContext();
    const pageQuery = useCallback(
        (page: number) =>
            albumQueries.list({
                query: { ...query, limit: itemsPerPage, startIndex: page * itemsPerPage },
                serverId,
            }),
        [itemsPerPage, query, serverId],
    );

    const grid = useInfiniteGrid({
        eventKey: pageKey || ItemListKey.ALBUM,
        itemsPerPage,
        listCountQuery,
        pageQuery,
        saveScrollOffset,
    });

    const rows = useGridRows(LibraryItem.ALBUM, ItemListKey.ALBUM, size);
    const { enableGridMultiSelect } = useGeneralSettings();

    return (
        <ItemGridList
            {...grid}
            enableExpansion
            enableMultiSelect={enableGridMultiSelect}
            gap={gap}
            itemsPerRow={itemsPerRow}
            itemType={LibraryItem.ALBUM}
            rows={rows}
            size={size}
        />
    );
};
