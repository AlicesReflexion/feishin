import clsx from 'clsx';
import { ReactNode, RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import {
    gridItems,
    GridLayout,
    gridPages,
    gridRange,
    gridSlice,
    keepPages,
    ROWS_ABOVE,
    Skipped,
} from './grid-window';
import { WalnutTileSkeleton } from './walnut-components';
import styles from './walnut.module.css';

import {
    GridPageQuery,
    useGridQueries,
} from '/@/renderer/components/item-list/helpers/use-infinite-grid';
import { useReturnKey } from '/@/renderer/features/shared/hooks/use-saved-scroll';

interface Position {
    end: number;
    focusIndex?: string;
    offset: number;
    pages: number;
    skipped: Skipped;
    start: number;
}

const positions = new Map<string, Position>();
// Of grids that are still there, on a page in the background
const readers = new Map<string, () => Position | undefined>();

interface GridProps<T> {
    empty?: string;
    hide?: (item: T) => boolean;
    identity: string;
    items?: T[];
    pageQuery?: GridPageQuery<T>;
    pageSize: number;
    random?: boolean;
    // `isNext` unless the tile is above the screen, where a scroll down does not lead
    render: (item: T, isNext: boolean) => ReactNode;
    round?: boolean;
    scrollRef: RefObject<HTMLDivElement | null>;
    single?: boolean;
    // As high as what `render` returns
    skeleton?: ReactNode;
}

export function WalnutGrid<T extends { id: string }>(props: GridProps<T>) {
    const { key } = useLocation();
    return <GridBody key={key} {...props} />;
}

function GridBody<T extends { id: string }>({
    empty,
    hide,
    identity,
    items,
    pageQuery,
    pageSize,
    random,
    render,
    round,
    scrollRef,
    single,
    skeleton,
}: GridProps<T>) {
    const { t } = useTranslation();
    const { gridRef, layout, pages, range, setPages, setSkipped, skipped } = useGridWindow(
        scrollRef,
        identity,
    );
    const { end, start } = range;
    // Half a page ahead once someone scrolls, so the next one is usually there before its first tile
    const wanted = start ? end + pageSize / 2 : end;
    const needed = gridPages(start, wanted, pageSize, pages, skipped);
    const prevWindow = useRef(needed);
    const { first, last } = single ? needed : keepPages(prevWindow.current, needed);
    useLayoutEffect(() => {
        prevWindow.current = { first, last };
    }, [first, last]);
    const { data, loading, refresh, refreshing, retry } = useGridQueries(
        pageQuery,
        first,
        last,
        single,
    );
    const all = data[0]?.items;
    const local = useMemo(() => {
        if (items) return items;
        if (!single || !all) return undefined;
        const ids = new Set<string>();
        return all.filter((item) => {
            if (ids.has(item.id) || hide?.(item)) return false;
            ids.add(item.id);
            return true;
        });
    }, [all, hide, items, single]);

    const {
        count: pageCount,
        more,
        nextSkipped,
        tiles,
    } = useMemo(
        () => gridItems(single ? [] : data, first, pages, pageSize, skipped, hide),
        [data, first, hide, pageSize, pages, single, skipped],
    );
    const count = local?.length ?? (single ? Math.max(end, pageSize) : pageCount);

    useLayoutEffect(() => {
        if (nextSkipped !== skipped) setSkipped(nextSkipped);
    }, [nextSkipped, setSkipped, skipped]);

    useEffect(() => {
        if (layout && more && !loading && !retry && wanted > count) {
            setPages(pages + 1);
        }
    }, [count, retry, layout, loading, more, pages, setPages, wanted]);

    const nextFrom = start && layout ? start + ROWS_ABOVE * layout.columns : 0;
    const slice = gridSlice(start, end, count, layout?.columns);
    const style = layout && {
        paddingBottom:
            Math.max(0, Math.ceil((count - slice.end) / layout.columns)) * layout.rowHeight,
        paddingTop: (slice.start / layout.columns) * layout.rowHeight,
    };

    return (
        <>
            <div
                className={clsx(round ? styles.artistGrid : styles.albumGrid, styles.virtualGrid)}
                ref={gridRef}
                style={style}
            >
                {Array.from({ length: Math.max(0, slice.end - slice.start) }, (_, i) => {
                    const index = slice.start + i;
                    const item = local?.[index] ?? tiles.get(index);
                    return (
                        <div data-grid-index={index} key={item?.id ?? 'loading-' + index}>
                            {item
                                ? render(item, index >= nextFrom)
                                : retry && !loading
                                  ? null
                                  : (skeleton ?? <WalnutTileSkeleton round={round} />)}
                        </div>
                    );
                })}
            </div>
            {retry ? (
                <div className={clsx(styles.more, styles.gridRetry)}>
                    <span className={styles.error}>{t('error.genericError')}</span>
                    <button className={styles.moreButton} onClick={() => retry()} type="button">
                        {t('common.retry')}
                    </button>
                </div>
            ) : !count ? (
                <p className={styles.empty}>{empty}</p>
            ) : random || more ? (
                <div className={styles.more}>
                    <button
                        className={styles.moreButton}
                        disabled={loading || (random && refreshing)}
                        onClick={() => (random ? refresh?.() : setPages(pages + 1))}
                        type="button"
                    >
                        {random
                            ? t('common.refresh')
                            : t(
                                  round
                                      ? 'page.albumArtistList.loadMore'
                                      : 'page.albumList.loadMore',
                              )}
                    </button>
                </div>
            ) : null}
        </>
    );
}

function useGridWindow(scrollRef: RefObject<HTMLDivElement | null>, identity: string) {
    const location = useLocation();
    const returnKey = useReturnKey();
    const key = location.key + ':' + identity;
    const [saved] = useState(() => {
        if (!returnKey) return undefined;
        const savedKey = returnKey + ':' + identity;
        return readers.get(savedKey)?.() ?? positions.get(savedKey);
    });
    const gridRef = useRef<HTMLDivElement>(null);
    const viewportRef = useRef<HTMLElement | null>(null);
    const [layout, setLayout] = useState<GridLayout>();
    const [range, setRange] = useState({ end: saved?.end ?? 12, start: saved?.start ?? 0 });
    const [pages, setPages] = useState(saved?.pages ?? 1);
    const [skipped, setSkipped] = useState<Skipped>(saved?.skipped ?? {});
    const latest = useRef({ ...range, pages, skipped });
    const focusIndex = useRef(saved?.focusIndex);

    useLayoutEffect(() => {
        latest.current = { ...range, pages, skipped };
    }, [range, pages, skipped]);

    useLayoutEffect(() => {
        const read = () => {
            const viewport = viewportRef.current;
            if (!viewport) return undefined;
            const focused = viewport.querySelector<HTMLElement>(
                '[data-grid-index]:has(a:focus-visible)',
            );
            return {
                ...latest.current,
                focusIndex: focused?.dataset.gridIndex,
                offset: viewport.scrollTop,
            };
        };
        readers.set(key, read);
        return () => {
            readers.delete(key);
            const position = read();
            if (!position) return;
            positions.delete(key);
            positions.set(key, position);
            if (positions.size > 50) positions.delete(positions.keys().next().value!);
        };
    }, [key]);

    useEffect(() => {
        // NativeScrollArea creates its OverlayScrollbars viewport in the parent's effect.
        let lastWidth = 0;
        let lastHeight = 0;
        let lastTileHeight = 0;
        const observer = new ResizeObserver(measure);
        function measure() {
            const grid = gridRef.current;
            const viewport = viewportRef.current;
            const tile = grid?.querySelector(':scope > :not(:empty)');
            if (!grid || !viewport || !tile || !grid.clientWidth || !viewport.clientHeight) return;
            // Not from its box on screen, which is smaller while the page moves
            const tileHeight = parseFloat(getComputedStyle(tile).height);
            if (!tileHeight) return;
            if (
                grid.clientWidth === lastWidth &&
                viewport.clientHeight === lastHeight &&
                Math.abs(tileHeight - lastTileHeight) < 0.5
            ) {
                return;
            }
            const css = getComputedStyle(grid);
            const rowHeight = tileHeight + (parseFloat(css.rowGap) || 0);
            lastWidth = grid.clientWidth;
            lastHeight = viewport.clientHeight;
            lastTileHeight = tileHeight;
            const next = {
                columns: css.gridTemplateColumns.split(' ').length,
                height: viewport.clientHeight,
                rowHeight,
                top:
                    grid.getBoundingClientRect().top -
                    viewport.getBoundingClientRect().top +
                    viewport.scrollTop,
            };
            setLayout((prev) =>
                prev &&
                prev.columns === next.columns &&
                prev.height === next.height &&
                Math.abs(prev.top - next.top) < 1 &&
                Math.abs(prev.rowHeight - next.rowHeight) < 0.5
                    ? prev
                    : next,
            );
        }
        const mutations = new MutationObserver(attach);
        function attach() {
            if (viewportRef.current) return;
            const viewport = scrollRef.current?.querySelector<HTMLElement>(
                '[data-overlayscrollbars-viewport]',
            );
            if (!viewport || !gridRef.current) return;
            mutations.disconnect();
            viewportRef.current = viewport;
            observer.observe(gridRef.current);
            observer.observe(viewport);
            measure();
        }
        attach();
        if (!viewportRef.current && scrollRef.current) {
            mutations.observe(scrollRef.current, { childList: true });
        }
        return () => {
            mutations.disconnect();
            viewportRef.current = null;
            observer.disconnect();
        };
    }, [scrollRef]);

    const initialized = useRef(false);
    useLayoutEffect(() => {
        const viewport = viewportRef.current;
        if (!layout || !viewport) return;
        // The spacers are in the DOM now, so even a cold, deep return can scroll immediately.
        if (!initialized.current) {
            viewport.scrollTop = saved?.offset ?? 0;
            initialized.current = true;
        }
        let previous: typeof range = latest.current;
        const update = () => {
            const next = gridRange(layout, viewport.scrollTop);
            if (next.start !== previous.start || next.end !== previous.end) {
                previous = next;
                setRange(next);
            }
        };
        update();
        viewport.addEventListener('scroll', update, { passive: true });
        return () => viewport.removeEventListener('scroll', update);
    }, [layout, saved]);

    useLayoutEffect(() => {
        if (!layout || !focusIndex.current) return;
        if (document.activeElement !== document.body) {
            focusIndex.current = undefined;
            return;
        }
        const tile = gridRef.current?.querySelector<HTMLAnchorElement>(
            '[data-grid-index="' + focusIndex.current + '"] a',
        );
        if (tile) {
            tile.focus({ preventScroll: true });
            focusIndex.current = undefined;
        }
    });

    return { gridRef, layout, pages, range, setPages, setSkipped, skipped };
}
