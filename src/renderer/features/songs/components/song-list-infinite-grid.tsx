import { UseSuspenseQueryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { useInfiniteGrid } from '/@/renderer/components/item-list/helpers/use-infinite-grid';
import { ItemGridList } from '/@/renderer/components/item-list/item-grid-list/item-grid-list';
import { ItemListGridComponentProps } from '/@/renderer/components/item-list/types';
import { useListContext } from '/@/renderer/context/list-context';
import { songsQueries } from '/@/renderer/features/songs/api/songs-api';
import { useGeneralSettings } from '/@/renderer/store';
import { LibraryItem, SongListQuery, SongListSort, SortOrder } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

const DEFAULT_QUERY: Omit<SongListQuery, 'limit' | 'startIndex'> = {
    sortBy: SongListSort.NAME,
    sortOrder: SortOrder.ASC,
};

interface SongListInfiniteGridProps extends ItemListGridComponentProps<SongListQuery> {}

export const SongListInfiniteGrid = ({
    gap = 'md',
    itemsPerPage = 100,
    itemsPerRow,
    query = DEFAULT_QUERY,
    saveScrollOffset = true,
    serverId,
    size,
}: SongListInfiniteGridProps) => {
    const listCountQuery = songsQueries.listCount({
        query: { ...query, limit: itemsPerPage },
        serverId: serverId,
    }) as UseSuspenseQueryOptions<number, Error, number, readonly unknown[]>;

    const { pageKey } = useListContext();
    const pageQuery = useCallback(
        (page: number) =>
            songsQueries.list({
                query: { ...query, limit: itemsPerPage, startIndex: page * itemsPerPage },
                serverId,
            }),
        [itemsPerPage, query, serverId],
    );

    const grid = useInfiniteGrid({
        eventKey: pageKey || ItemListKey.SONG,
        itemsPerPage,
        listCountQuery,
        pageQuery,
        saveScrollOffset,
    });

    const rows = useGridRows(LibraryItem.SONG, ItemListKey.SONG, size);
    const { enableGridMultiSelect } = useGeneralSettings();

    return (
        <ItemGridList
            {...grid}
            enableMultiSelect={enableGridMultiSelect}
            gap={gap}
            itemsPerRow={itemsPerRow}
            itemType={LibraryItem.SONG}
            rows={rows}
            size={size}
        />
    );
};
