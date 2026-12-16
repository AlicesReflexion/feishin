import {
    useMutation,
    useQueries,
    useQueryClient,
    UseQueryOptions,
    useSuspenseQuery,
    UseSuspenseQueryOptions,
} from '@tanstack/react-query';
import throttle from 'lodash/throttle';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { ItemCardProps } from '/@/renderer/components/item-card/item-card';
import { useItemListScrollPersist } from '/@/renderer/components/item-list/helpers/use-item-list-scroll-persist';
import { useListContext } from '/@/renderer/context/list-context';
import { eventEmitter } from '/@/renderer/events/event-emitter';
import { getListRefreshMutationKey } from '/@/renderer/features/shared/components/list-refresh-button';
import { BasePaginatedResponse } from '/@/shared/types/domain-types';

export type GridPageQuery<T> = (page: number) => UseQueryOptions<BasePaginatedResponse<T[]>>;

const GRID_CACHE_TIME = 30_000;

type Card = NonNullable<ItemCardProps['data']>;

interface InfiniteGridProps<T extends Card> {
    eventKey: string;
    itemsPerPage: number;
    listCountQuery: UseSuspenseQueryOptions<number>;
    pageQuery: GridPageQuery<T>;
    saveScrollOffset: boolean;
}

// Plain list keys keep optimistic updates working. Release pages as their observers leave the range.
export function useGridQueries<T>(
    pageQuery: GridPageQuery<T> | undefined,
    first: number,
    last: number,
    single = false,
) {
    const queries = useMemo(
        () =>
            pageQuery
                ? Array.from({ length: last - first + 1 }, (_, i) => ({
                      ...pageQuery(first + i),
                      ...(!single && { gcTime: GRID_CACHE_TIME }),
                  }))
                : [],
        [first, last, pageQuery, single],
    );
    const results = useQueries({ queries });
    const dataRef = useRef<(BasePaginatedResponse<T[]> | undefined)[]>([]);
    const nextData = results.map((result) => result.data);
    const data =
        dataRef.current.length === nextData.length &&
        dataRef.current.every((item, i) => item === nextData[i])
            ? dataRef.current
            : nextData;
    useLayoutEffect(() => {
        dataRef.current = data;
    }, [data]);
    const client = useQueryClient();
    const previous = useRef<typeof queries>([]);
    useEffect(() => {
        if (single) return;
        // Leave the final window warm for quick Back navigation. While scrolling,
        // immediately discard pages that no view is using anymore.
        const cache = client.getQueryCache();
        for (const { queryKey } of previous.current) {
            const page = cache.find({ exact: true, queryKey });
            if (page && !page.getObserversCount() && page.gcTime === GRID_CACHE_TIME)
                cache.remove(page);
        }
        previous.current = queries;
    }, [client, queries, single]);
    return {
        data,
        loading: results.some((result) => !result.data && result.isFetching),
        refresh: results[0]?.refetch,
        refreshing: results[0]?.isFetching,
        retry: results.find((result) => result.isError)?.refetch,
    };
}

export function useInfiniteGrid<T extends Card>({
    eventKey,
    itemsPerPage,
    listCountQuery,
    pageQuery,
    saveScrollOffset,
}: InfiniteGridProps<T>) {
    const { data: itemCount } = useSuspenseQuery(listCountQuery);
    const { setItemCount } = useListContext();
    useEffect(() => {
        setItemCount?.(itemCount);
    }, [itemCount, setItemCount]);

    const maxPage = Math.ceil(itemCount / itemsPerPage) - 1;
    const [range, setRange] = useState({ first: 0, last: -1 });
    const pendingRange = useRef(range);
    const commitRange = useMemo(
        () =>
            throttle(
                (next: { first: number; last: number }) =>
                    setRange((prev) =>
                        prev.first === next.first && prev.last === next.last ? prev : next,
                    ),
                100,
                { leading: true, trailing: true },
            ),
        [],
    );
    useEffect(() => () => commitRange.cancel(), [commitRange]);
    const onRangeChanged = useCallback(
        ({ startIndex, stopIndex }: { startIndex: number; stopIndex: number }) => {
            const buffer = Math.floor(itemsPerPage / 2);
            const first = Math.max(0, Math.floor((startIndex - buffer) / itemsPerPage));
            const last = Math.min(maxPage, Math.floor((stopIndex + buffer) / itemsPerPage));
            // Prefetch half a page out, evict a full page out without inventing pages on big jumps.
            const prev = pendingRange.current;
            const left = Math.max(0, Math.floor(startIndex / itemsPerPage) - 1);
            const right = Math.min(maxPage, Math.floor(stopIndex / itemsPerPage) + 1);
            const next = {
                first: left < first && left >= prev.first && left <= prev.last ? left : first,
                last: right > last && right >= prev.first && right <= prev.last ? right : last,
            };
            if (prev.first === next.first && prev.last === next.last) return;
            pendingRange.current = next;
            commitRange(next);
        },
        [commitRange, itemsPerPage, maxPage],
    );

    const first = Math.min(range.first, Math.max(0, maxPage));
    const last = Math.min(range.last, maxPage);
    const { data: pages } = useGridQueries(pageQuery, first, last);
    const grid = useMemo(() => {
        const loadedItems: T[] = [];
        const indexById = new Map<string, number>();
        pages.forEach((data, i) => {
            data?.items.forEach((item, offset) => {
                loadedItems.push(item);
                indexById.set(item.id, (first + i) * itemsPerPage + offset);
            });
        });

        return {
            data: loadedItems,
            getItem: (index: number) =>
                pages[Math.floor(index / itemsPerPage) - first]?.items[index % itemsPerPage],
            getItemIndex: (id: string) => indexById.get(id),
        };
    }, [first, itemsPerPage, pages]);

    const client = useQueryClient();
    const { mutate } = useMutation({
        mutationFn: () => client.invalidateQueries(),
        mutationKey: getListRefreshMutationKey(eventKey),
    });
    useEffect(() => {
        const refresh = ({ key }: { key: string }) => {
            if (key === eventKey) mutate();
        };
        eventEmitter.on('ITEM_LIST_REFRESH', refresh);
        return () => {
            eventEmitter.off('ITEM_LIST_REFRESH', refresh);
        };
    }, [eventKey, mutate]);

    const { handleOnScrollEnd, scrollOffset } = useItemListScrollPersist({
        enabled: saveScrollOffset,
    });
    const offset = useRef(scrollOffset ?? 0);
    useLayoutEffect(() => () => handleOnScrollEnd(offset.current), [handleOnScrollEnd]);
    const onScroll = useCallback((value: number) => {
        offset.current = value;
    }, []);

    const initialTop = useMemo(
        () => ({ to: scrollOffset ?? 0, type: 'offset' as const }),
        [scrollOffset],
    );

    return {
        ...grid,
        initialTop,
        itemCount,
        onRangeChanged,
        onScroll,
    };
}
