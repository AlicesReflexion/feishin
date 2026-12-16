import { UseSuspenseQueryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { useInfiniteGrid } from '/@/renderer/components/item-list/helpers/use-infinite-grid';
import { ItemGridList } from '/@/renderer/components/item-list/item-grid-list/item-grid-list';
import { ItemListGridComponentProps } from '/@/renderer/components/item-list/types';
import { playlistsQueries } from '/@/renderer/features/playlists/api/playlists-api';
import { useGeneralSettings } from '/@/renderer/store';
import {
    LibraryItem,
    PlaylistListQuery,
    PlaylistListSort,
    SortOrder,
} from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

const DEFAULT_QUERY: Omit<PlaylistListQuery, 'limit' | 'startIndex'> = {
    sortBy: PlaylistListSort.NAME,
    sortOrder: SortOrder.ASC,
};

interface PlaylistListInfiniteGridProps extends ItemListGridComponentProps<PlaylistListQuery> {}

export const PlaylistListInfiniteGrid = ({
    gap = 'md',
    itemsPerPage = 100,
    itemsPerRow,
    query = DEFAULT_QUERY,
    saveScrollOffset = true,
    serverId,
    size,
}: PlaylistListInfiniteGridProps) => {
    const listCountQuery = playlistsQueries.listCount({
        query: { ...query },
        serverId: serverId,
    }) as UseSuspenseQueryOptions<number, Error, number, readonly unknown[]>;

    const pageQuery = useCallback(
        (page: number) =>
            playlistsQueries.list({
                query: { ...query, limit: itemsPerPage, startIndex: page * itemsPerPage },
                serverId,
            }),
        [itemsPerPage, query, serverId],
    );

    const grid = useInfiniteGrid({
        eventKey: ItemListKey.PLAYLIST,
        itemsPerPage,
        listCountQuery,
        pageQuery,
        saveScrollOffset,
    });

    const rows = useGridRows(LibraryItem.PLAYLIST, ItemListKey.PLAYLIST, size);
    const { enableGridMultiSelect } = useGeneralSettings();

    return (
        <ItemGridList
            {...grid}
            enableMultiSelect={enableGridMultiSelect}
            gap={gap}
            itemsPerRow={itemsPerRow}
            itemType={LibraryItem.PLAYLIST}
            rows={rows}
            size={size}
        />
    );
};
