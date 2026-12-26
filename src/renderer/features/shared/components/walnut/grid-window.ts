export interface GridLayout {
    columns: number;
    height: number;
    rowHeight: number;
    top: number;
}

// A calm scroll goes no further than three rows at a time, so that many are ready below the screen
export const ROWS_ABOVE = 2;
const ROWS_BELOW = 3;

export const gridRange = (layout: GridLayout, scrollTop: number) => {
    const { columns, height, rowHeight, top } = layout;
    const offset = scrollTop - top;
    // Negative while a header is above the grid
    const topRow = Math.floor(offset / rowHeight);
    const firstRow = Math.max(0, topRow - ROWS_ABOVE);
    // One row more than fits, as the first and the last one can both be cut off. A row is mounted
    // even below a tall header, to be measured.
    const endRow = topRow + Math.ceil(height / rowHeight) + 1 + ROWS_BELOW;
    return {
        end: Math.max(firstRow + 1, endRow) * columns,
        start: firstRow * columns,
    };
};

// A hidden artist or an overlap between server pages shifts subsequent display indexes.
// Remember only those exceptions, never a row or its artwork.
export type Skipped = Record<number, number>;

// Retain one adjacent page from the previous window so jitter across a page break does not refetch.
export const keepPages = (
    prev: { first: number; last: number },
    next: { first: number; last: number },
) => ({
    first:
        next.first > 0 && next.first - 1 >= prev.first && next.first - 1 <= prev.last
            ? next.first - 1
            : next.first,
    last: next.last + 1 >= prev.first && next.last + 1 <= prev.last ? next.last + 1 : next.last,
});

export const pageStart = (page: number, size: number, skipped: Skipped) => {
    let start = page * size;
    for (const key in skipped) {
        if (Number(key) < page) start -= skipped[key];
    }
    return start;
};

export const gridPages = (
    start: number,
    end: number,
    size: number,
    pages: number,
    skipped: Skipped,
) => {
    const pageAt = (index: number) => {
        let page = Math.min(pages - 1, Math.floor(index / size));
        while (page + 1 < pages && pageStart(page + 1, size, skipped) <= index) page++;
        return page;
    };
    // Include the previous page to deduplicate results across the boundary.
    return { first: Math.max(0, pageAt(start) - 1), last: pageAt(Math.max(start, end - 1)) };
};

export function gridItems<T extends { id: string }>(
    results: (undefined | { items: T[]; totalRecordCount: null | number })[],
    first: number,
    pages: number,
    pageSize: number,
    skipped: Skipped,
    hide?: (item: T) => boolean,
) {
    const seen = new Set<string>();
    let nextSkipped = skipped;
    const tiles = new Map<number, T>();
    let count = pageStart(pages, pageSize, skipped);
    let more = false;
    results.forEach((data, i) => {
        if (!data) return;
        const page = first + i;
        const base = pageStart(page, pageSize, nextSkipped);
        const before = seen.size;
        let added = 0;
        for (const item of data.items) {
            if (seen.has(item.id)) continue;
            seen.add(item.id);
            if (hide?.(item)) continue;
            tiles.set(base + added++, item);
        }
        const total = data.totalRecordCount;
        if (page === 0 || results[i - 1]) {
            const missing = pageSize - added;
            if ((skipped[page] ?? 0) !== missing) {
                nextSkipped = { ...nextSkipped };
                if (missing) nextSkipped[page] = missing;
                else delete nextSkipped[page];
            }
        }
        if (page === pages - 1) {
            count = base + added;
            more =
                data.items.length === pageSize &&
                seen.size > before &&
                (total == null || total <= 0 || (page + 1) * pageSize < total);
        }
    });

    return { count, more, nextSkipped, tiles };
}

// A return to a shorter library still needs a real row for initial measurement.
export function gridSlice(start: number, end: number, count: number, columns = 1) {
    if (start >= count) {
        start = Math.max(0, Math.ceil(count / columns) * columns - (end - start));
    }
    return { end: Math.min(count, end), start };
}
