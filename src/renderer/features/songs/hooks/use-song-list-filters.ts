import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

import { useSearchTermFilter } from '/@/renderer/features/shared/hooks/use-search-term-filter';
import { useSortByFilter } from '/@/renderer/features/shared/hooks/use-sort-by-filter';
import { useSortOrderFilter } from '/@/renderer/features/shared/hooks/use-sort-order-filter';
import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import {
    parseArrayParam,
    parseBooleanParam,
    setMultipleSearchParams,
    setSearchParam,
} from '/@/renderer/utils/query-params';
import { runInUrlTransition } from '/@/renderer/utils/url-transition';
import { SongListSort, SortOrder } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

export const useSongListFilters = (listKey?: ItemListKey) => {
    const resolvedListKey = listKey ?? ItemListKey.SONG;

    const { sortBy } = useSortByFilter<SongListSort>(SongListSort.NAME, resolvedListKey);

    const { sortOrder } = useSortOrderFilter(SortOrder.ASC, resolvedListKey);

    const { searchTerm, setSearchTerm } = useSearchTermFilter('');

    const [searchParams, setSearchParams] = useSearchParams();

    const genreId = useMemo(
        () => parseArrayParam(searchParams, FILTER_KEYS.SONG.GENRE_ID),
        [searchParams],
    );

    const artistIds = useMemo(
        () => parseArrayParam(searchParams, FILTER_KEYS.SONG.ARTIST_IDS),
        [searchParams],
    );

    const favorite = useMemo(
        () => parseBooleanParam(searchParams, FILTER_KEYS.SONG.FAVORITE),
        [searchParams],
    );

    const setGenreId = useCallback(
        (value: null | string[]) => {
            runInUrlTransition(() => {
                setSearchParams((prev) => setSearchParam(prev, FILTER_KEYS.SONG.GENRE_ID, value), {
                    replace: true,
                });
            });
        },
        [setSearchParams],
    );

    const setArtistIds = useCallback(
        (value: null | string[]) => {
            runInUrlTransition(() => {
                setSearchParams(
                    (prev) => setSearchParam(prev, FILTER_KEYS.SONG.ARTIST_IDS, value),
                    {
                        replace: true,
                    },
                );
            });
        },
        [setSearchParams],
    );

    const setFavorite = useCallback(
        (value: boolean | null) => {
            runInUrlTransition(() => {
                setSearchParams((prev) => setSearchParam(prev, FILTER_KEYS.SONG.FAVORITE, value), {
                    replace: true,
                });
            });
        },
        [setSearchParams],
    );

    const clear = useCallback(() => {
        runInUrlTransition(() => {
            setSearchParams(
                (prev) =>
                    setMultipleSearchParams(prev, {
                        [FILTER_KEYS.SHARED.SEARCH_TERM]: null,
                        [FILTER_KEYS.SONG.ARTIST_IDS]: null,
                        [FILTER_KEYS.SONG.FAVORITE]: null,
                        [FILTER_KEYS.SONG.GENRE_ID]: null,
                    }),
                { replace: true },
            );
        });
    }, [setSearchParams]);

    const query = useMemo(
        () => ({
            [FILTER_KEYS.SHARED.SEARCH_TERM]: searchTerm ?? undefined,
            [FILTER_KEYS.SHARED.SORT_BY]: sortBy ?? undefined,
            [FILTER_KEYS.SHARED.SORT_ORDER]: sortOrder ?? undefined,
            [FILTER_KEYS.SONG.ARTIST_IDS]: artistIds ?? undefined,
            [FILTER_KEYS.SONG.FAVORITE]: favorite ?? undefined,
            [FILTER_KEYS.SONG.GENRE_ID]: genreId ?? undefined,
        }),
        [searchTerm, sortBy, sortOrder, artistIds, favorite, genreId],
    );

    return {
        clear,
        query,
        setArtistIds,
        setFavorite,
        setGenreId,
        setSearchTerm,
    };
};
