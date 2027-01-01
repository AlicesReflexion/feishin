import type { Piece } from '/@/shared/types/classical-types';

import groupBy from 'lodash/groupBy';
import uniqBy from 'lodash/uniqBy';

import { getNameWithOpus } from '/@/renderer/features/classical/utils/piece-facts';
import { getSetName } from '/@/renderer/features/classical/utils/set-names';

// The works of a composer in rows: a numbered series, a collection, or what is of the same kind

export interface WorkRow {
    // If the row is what is in it
    collection: null | Piece;
    key: string;
    // Null for what has no row of its own
    name: null | string;
    ownedCount: number;
    pieces: Piece[];
}

// Fewer are no row of their own
const MIN_PIECES = 3;
// How many need a number of their own in a series. Some have more without one than others.
const MOST = 0.6;

const isOwned = ({ recordingCount }: Piece) => recordingCount > 0;
const yearOf = ({ firstYear, lastYear, premiered, published }: Piece) =>
    firstYear ?? lastYear ?? premiered ?? published ?? Infinity;
const byYear = (a: Piece, b: Piece) => {
    const [yearA, yearB] = [yearOf(a), yearOf(b)];
    return yearA === yearB ? a.name.localeCompare(b.name) : yearA - yearB;
};
const byPosition = (a: Piece, b: Piece) => (a.position ?? Infinity) - (b.position ?? Infinity);

const getKind = ({ form, set }: Piece) =>
    (set ?? form ?? '').toLowerCase().replaceAll('-', ' ').trim();

// Those with a number of their own, if that is what most of them have
const getSeries = (pieces: Piece[]) => {
    const numbered = uniqBy(
        pieces.filter(({ number }) => number !== null).sort(byYear),
        ({ number }) => number,
    );
    const isSeries = numbered.length >= MIN_PIECES && numbered.length >= pieces.length * MOST;
    return isSeries ? numbered.sort((a, b) => a.number! - b.number!) : [];
};

const toRow = (values: Omit<WorkRow, 'ownedCount'>): WorkRow => ({
    ...values,
    ownedCount: values.pieces.filter(isOwned).length,
});

// Those with the most in the library come first, and what has no row of its own is at the end
export const getWorkRows = (all: Piece[]): WorkRow[] => {
    const byId = new Map(all.map((piece) => [piece.id, piece]));
    const rows: WorkRow[] = [];
    const rest = new Set(all);
    const take = (row: WorkRow) => {
        rows.push(row);
        for (const piece of row.pieces) rest.delete(piece);
    };

    for (const [set, pieces] of Object.entries(groupBy(all, 'set'))) {
        const series = getSeries(pieces.filter(({ isCollection }) => !isCollection));
        if (!series.length || !series[0].set) continue;
        take(toRow({ collection: null, key: set, name: getSetName(series), pieces: series }));
    }

    // A collection is one thing until the library has something of it
    const inCollection = groupBy(
        [...rest].filter(({ parentId }) => parentId && byId.has(parentId)),
        'parentId',
    );
    for (const collection of all.filter(({ isCollection }) => isCollection)) {
        const pieces = inCollection[collection.id] ?? [];
        const isShown = pieces.length >= MIN_PIECES && pieces.some(isOwned);
        if (isShown) {
            const sorted = pieces.sort(byPosition);
            const name = getNameWithOpus(collection);
            take(toRow({ collection, key: collection.id, name, pieces: sorted }));
        } else if (!pieces.some(isOwned)) {
            for (const piece of pieces) rest.delete(piece);
        }
        // Everything in it is somewhere else, unless the library only has it as a whole
        const parts = all.filter(({ parentId }) => parentId === collection.id);
        const isWhole = isOwned(collection) && !parts.some(isOwned);
        const isEmpty = !pieces.length && parts.length > 0 && !isWhole;
        if (isShown || isEmpty || pieces.some(isOwned)) rest.delete(collection);
    }

    const sorted = [...rest].sort(byYear);
    for (const [kind, pieces] of Object.entries(groupBy(sorted, getKind))) {
        if (!kind) continue;
        const name = getSetName(pieces);
        // What is left of a series isn't another one
        const isLeft = rows.some((row) => row.name === name);
        if (isLeft || pieces.length < MIN_PIECES) continue;
        take(toRow({ collection: null, key: kind, name, pieces }));
    }
    rows.sort((a, b) => b.ownedCount - a.ownedCount || b.pieces.length - a.pieces.length);
    if (rest.size) {
        const pieces = [...rest].sort(byYear);
        rows.push(toRow({ collection: null, key: '', name: null, pieces }));
    }
    return rows;
};
