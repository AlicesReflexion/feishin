import { useMemo } from 'react';

import { useSearchTermFilter } from '/@/renderer/features/shared/hooks/use-search-term-filter';
import { useSortByFilter } from '/@/renderer/features/shared/hooks/use-sort-by-filter';
import { useSortOrderFilter } from '/@/renderer/features/shared/hooks/use-sort-order-filter';
import { PlaylistListSort } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

export const usePlaylistListFilters = () => {
    const sortByFilter = useSortByFilter<PlaylistListSort>(
        PlaylistListSort.NAME,
        ItemListKey.PLAYLIST,
    );
    const sortOrderFilter = useSortOrderFilter(null, ItemListKey.PLAYLIST);

    const { searchTerm, setSearchTerm } = useSearchTermFilter('');

    const query = useMemo(
        () => ({
            searchTerm: searchTerm ?? undefined,
            sortBy: sortByFilter.sortBy ?? undefined,
            sortOrder: sortOrderFilter.sortOrder ?? undefined,
        }),
        [searchTerm, sortByFilter.sortBy, sortOrderFilter.sortOrder],
    );

    return {
        query,
        setSearchTerm,
    };
};
