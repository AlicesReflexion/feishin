import type { Person } from '/@/renderer/features/classical/utils/board-people';
import type { SortedPiece } from '/@/renderer/features/classical/utils/piece-kinds';
import type { Measure, Place } from '/@/renderer/features/classical/utils/room-layout';

import groupBy from 'lodash/groupBy';
import minBy from 'lodash/minBy';
import orderBy from 'lodash/orderBy';
import sumBy from 'lodash/sumBy';
import uniqBy from 'lodash/uniqBy';

import { getPieceNames } from '/@/renderer/features/classical/utils/piece-labels';
import { getSetName } from '/@/renderer/features/classical/utils/set-names';
import { typeset } from '/@/renderer/utils/typeset';

// What a composer has of what was chosen, below their face: the numbers of a series, and the names of
// the rest

// How many names of each composer there are, until everybody has space
export const PIECE_CAPS = [99, 6, 3, 1];

export interface PieceText {
    composerId: string;
    fontSize: number;
    height: number;
    // How many pieces there is no space for, instead of a text
    hiddenCount?: number;
    key: string;
    kind: 'life' | 'more' | 'name' | 'number' | 'set';
    pieceId?: string;
    text: string;
    width: number;
    x: number;
    y: number;
}
type Unplaced = Pick<PieceText, 'fontSize' | 'hiddenCount' | 'key' | 'kind' | 'pieceId' | 'text'>;

// Fewer numbers don't tell anything
const MIN_SERIES = 3;
const LINE = 1.16;
// Above and below a text
const SPACE = 4;
// Beside it
const MARGIN = { life: 0, more: 8, name: 8, number: 6, set: 6 };
const MIN_NUMBER = 34;
const MORE_WIDTH = 104;
// From the top of a line to the foot of its letters
const BASELINE = 0.93;

const FACE = 40;
const NAME_SIZE = 19;
const NAME_X = 50;
const HEADER = 43;
// Between two composers, and between two columns
const GAP = 12;
const COLUMN_GAP = 20;
const MIN_TWO_COLUMNS = 420;
// No composer takes less
const LEAST = 72;

const MIN_SIZE = 13;

const { compare } = new Intl.Collator(undefined, { numeric: true });

// Something huge can be seen from afar, if no word has to be broken for that
const getSize = (seconds: number, text: string, width: number, measure: Measure) => {
    const longest = Math.max(...text.split(' ').map((word) => measure(word, 1)));
    const fitting = Math.floor((width - MARGIN.name * 2 - 1) / longest);
    const size = Math.round(Math.min(31, 15 + Math.sqrt(seconds / 60) * 1.9, width / 7.6));
    return Math.max(MIN_SIZE, Math.min(size, fitting));
};

const getTexts = (
    entries: SortedPiece[],
    cap: number,
    width: number,
    measure: Measure,
): Unplaced[] => {
    const isCapped = cap < PIECE_CAPS[0];
    const bySet = Object.entries(groupBy(entries, ({ piece }) => piece.set ?? ''));
    const series = bySet
        .filter(([set]) => set)
        .map(([set, own]) => {
            const numbered = own.filter(({ piece }) => piece.number !== null);
            const unique = uniqBy(numbered, ({ piece }) => piece.number);
            return { all: orderBy(unique, ({ piece }) => piece.number), set };
        })
        .filter(({ all }) => all.length >= MIN_SERIES);
    const sets = orderBy(series, ({ all }) => all.length, 'desc')
        .slice(0, isCapped ? Math.ceil(cap / 2) : undefined)
        .map(({ all, set }) => ({ all, set, shown: isCapped ? all.slice(0, cap * 3 + 4) : all }));

    const inSeries = new Set(series.flatMap(({ all }) => all));
    const rest = orderBy(
        entries.filter((entry) => !inSeries.has(entry)),
        ({ piece }) => piece.seconds,
        'desc',
    );
    // "and 1 more" takes as much space as the one
    const named = rest.slice(0, rest.length > cap + 1 ? cap : undefined);
    const names = getPieceNames(named.map(({ piece }) => piece));
    const hiddenCount = entries.length - named.length - sumBy(sets, ({ shown }) => shown.length);

    return [
        ...sets.flatMap(({ set, shown }): Unplaced[] => [
            {
                fontSize: 15,
                key: `set ${set}`,
                kind: 'set',
                text: typeset(getSetName(shown.map(({ piece }) => piece))),
            },
            ...shown.map(({ piece }): Unplaced => {
                const text = String(piece.number);
                const fontSize = getSize(piece.seconds, text, width, measure);
                return { fontSize, key: piece.id, kind: 'number', pieceId: piece.id, text };
            }),
        ]),
        ...named
            .map(({ piece }, i): Unplaced => {
                // A number stays with its "No."
                const text = typeset(names[i]).replace(/(\bNo\.) (?=\d)/g, '$1\u00a0');
                const fontSize = getSize(piece.seconds, text, width, measure);
                return { fontSize, key: piece.id, kind: 'name', pieceId: piece.id, text };
            })
            .sort((a, b) => compare(a.text, b.text)),
        ...(hiddenCount > 0
            ? [{ fontSize: 18, hiddenCount, key: 'more', kind: 'more' as const, text: '' }]
            : []),
    ];
};

// How many lines a text takes that is as wide as it can be
const countLines = (text: string, fontSize: number, width: number, measure: Measure) => {
    let lines = 1;
    let left = width;
    for (const word of text.split(' ')) {
        const own = measure(word, fontSize);
        if (own > left && left < width) {
            lines++;
            left = width;
        }
        // It is broken where the line ends
        lines += Math.max(0, Math.ceil(own / width) - 1);
        left -= own + measure(' ', fontSize);
    }
    return lines;
};

// Next to each other on the same foot, in as many lines as it takes
const flow = (texts: Unplaced[], composerId: string, width: number, measure: Measure) => {
    const placed: PieceText[] = [];
    let line: PieceText[] = [];
    let [x, top] = [0, 0];
    const endLine = () => {
        const foot = Math.max(...line.map(({ fontSize }) => fontSize * BASELINE));
        for (const text of line) text.y = top + foot - text.fontSize * BASELINE;
        top = Math.max(top, ...line.map(({ height, y }) => y + height));
        placed.push(...line);
        [line, x] = [[], 0];
    };
    for (const text of texts) {
        const { fontSize, kind } = text;
        const margins = MARGIN[kind] * 2;
        const own =
            kind === 'more' ? MORE_WIDTH : Math.ceil(measure(text.text, fontSize)) + margins;
        const needed = Math.max(own, kind === 'number' ? MIN_NUMBER : 0);
        const isLong = needed > width;
        const lines = isLong ? countLines(text.text, fontSize, width - margins, measure) : 1;
        if (line.length && x + needed > width) endLine();
        const height = Math.ceil(lines * fontSize * LINE) + SPACE * 2;
        line.push({ ...text, composerId, height, width: isLong ? width : needed, x, y: 0 });
        x += needed;
    }
    if (line.length) endLine();
    return { height: top, placed };
};

export interface Box {
    height: number;
    left: number;
    top: number;
    width: number;
}
export interface PersonPieces {
    entries: SortedPiece[];
    life: string;
    person: Person;
}

const getColumns = (count: number, box: Box) => (box.width > MIN_TWO_COLUMNS && count > 3 ? 2 : 1);

// Whether there can be space for so many, whatever their pieces are
export const canHavePieces = (count: number, box: Box) =>
    count * LEAST <= box.height * getColumns(count, box);

// Everybody of a room with their pieces, or null if that is more than there is space for
export const placePieces = (people: PersonPieces[], cap: number, box: Box, measure: Measure) => {
    const columns = getColumns(people.length, box);
    const width = (box.width - COLUMN_GAP * (columns - 1)) / columns;
    const all = people.map(({ entries, life, person }) => {
        const { id } = person.composer;
        const { height, placed } = flow(getTexts(entries, cap, width, measure), id, width, measure);
        return { height: HEADER + height, life, person, texts: placed };
    });
    // Where the longer column is as short as it can be, and the first one if they are the same
    const heightOf = (some: typeof all) => sumBy(some, 'height') + GAP * (some.length - 1);
    const splits = columns > 1 ? all.map((_, i) => all.length - i) : [all.length];
    const first = minBy(splits, (count) =>
        Math.max(heightOf(all.slice(0, count)), heightOf(all.slice(count))),
    );
    const split = [all.slice(0, first), all.slice(first)];
    if (split.some((column) => column.length && heightOf(column) > box.height)) return null;

    const places: { id: string; place: Place }[] = [];
    const texts: PieceText[] = [];
    split.forEach((column, i) => {
        const x = box.left + i * (width + COLUMN_GAP);
        let y = box.top;
        for (const { height, life, person, texts: own } of column) {
            const { id } = person.composer;
            const space = width - NAME_X;
            const fontSize = Math.min(NAME_SIZE, space / measure(person.name, 1));
            const nameY = life ? 1 : (FACE - fontSize) / 2;
            places.push({ id, place: { fontSize, nameX: NAME_X, nameY, size: FACE, x, y } });
            if (life) {
                texts.push({
                    composerId: id,
                    fontSize: 16,
                    height: 18,
                    key: `life ${id}`,
                    kind: 'life',
                    text: life,
                    width: space,
                    x: x + NAME_X,
                    y: y + 22,
                });
            }
            // What is beside a text is not part of what the eye lines up
            for (const text of own) {
                const key = `${id} ${text.key}`;
                texts.push({ ...text, key, x: x + text.x - 6, y: y + HEADER + text.y });
            }
            y += height + GAP;
        }
    });
    return { places, texts };
};
