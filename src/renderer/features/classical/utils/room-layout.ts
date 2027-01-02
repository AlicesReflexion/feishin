// Where everybody goes in the rooms of the pieces. The page never scrolls, so this has to know how large
// everything is before it is there.

// How wide a text is at a font size
export type Measure = (text: string, fontSize: number) => number;

// A room without anything is only its name, written upwards
export const SLIM_WIDTH = 56;
const MIN_WIDTH = 140;
// Rooms with more people are wider, and a little more than by their share
const CROWD = 1.15;

// `counts` has how many people are in each room, and the closed ones have none
export const getRoomWidths = (counts: number[], width: number, minWidth = MIN_WIDTH) => {
    const open = counts.filter(Boolean);
    const free = width - (counts.length - open.length) * SLIM_WIDTH;
    const least = Math.min(minWidth, free / open.length);
    const total = open.reduce((sum, count) => sum + count ** CROWD, 0);
    return counts.map((count) =>
        count ? least + ((free - least * open.length) * count ** CROWD) / total : SLIM_WIDTH,
    );
};

export interface Seat<T> {
    // Smaller if the name is too long for the room
    fontSize: number;
    person: T;
    size: number;
    width: number;
}
export interface Seating<T> {
    fontSize: number;
    gap: number;
    // Those there is no space for
    hidden: T[];
    rows: Seat<T>[][];
}

const SCALES = [1.8, 1.55, 1.35, 1.2, 1.05, 0.92, 0.8, 0.7, 0.62];
const CROWDED_SCALE = 0.78;
const MIN_FACE = 46;
const MAX_GROWTH = 38;
const GAP = 13;
// Between the face and the name, and beside the name
const NAME_GAP = 4;
const PADDING = 8;
const NAME_LINE = 1.1;
// "and 7 more"
const MORE_HEIGHT = 40;

interface Person {
    count: number;
    name: string;
}

// People in their order, in rows from left to right. Those with more pieces are larger, and all are as
// large as they can be. If there are too many, those with the most are there. Without an end to the
// height, everybody is.
export const seatPeople = <T extends Person>(
    people: T[],
    { height, width }: { height: number; width: number },
    measure: Measure,
): Seating<T> => {
    const most = Math.max(...people.map(({ count }) => count));
    const seat = (shown: T[], scale: number) => {
        const fontSize = Math.max(14.5, 13.5 + scale * 3.5);
        const gap = GAP * scale;
        const rows: Seat<T>[][] = [];
        let left = 0;
        let used = 0;
        let isNarrow = false;
        let rowHeight = 0;
        for (const person of shown) {
            const share = Math.sqrt(person.count / most);
            const size = Math.min(
                Math.round(scale * (MIN_FACE + MAX_GROWTH * share)),
                width - PADDING,
            );
            const nameWidth = measure(person.name, fontSize);
            const shrink = Math.min(1, (width - PADDING) / nameWidth);
            const ownWidth = Math.ceil(Math.max(size, nameWidth * shrink)) + PADDING;
            isNarrow ||= shrink < 1;
            if (!rows.length || ownWidth > left) {
                used += rowHeight + (rows.length ? gap : 0);
                rowHeight = 0;
                left = width;
                rows.push([]);
            }
            rows.at(-1)!.push({ fontSize: fontSize * shrink, person, size, width: ownWidth });
            left -= ownWidth;
            rowHeight = Math.max(rowHeight, size + NAME_GAP + fontSize * NAME_LINE);
        }
        const isThere = new Set(shown);
        const hidden = people.filter((person) => !isThere.has(person));
        const total = used + rowHeight + (hidden.length ? MORE_HEIGHT : 0);
        return { fits: total <= height, isNarrow, seating: { fontSize, gap, hidden, rows } };
    };
    if (height === Infinity) return seat(people, CROWDED_SCALE).seating;
    for (const scale of SCALES) {
        const { fits, isNarrow, seating } = seat(people, scale);
        if (fits && !isNarrow) return seating;
    }
    const ranked = people.toSorted((a, b) => b.count - a.count);
    const seatMost = (count: number) => {
        const shown = new Set(ranked.slice(0, count));
        return seat(
            people.filter((person) => shown.has(person)),
            CROWDED_SCALE,
        );
    };
    let [low, high] = [1, people.length];
    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (seatMost(middle).fits) low = middle;
        else high = middle - 1;
    }
    return seatMost(low).seating;
};

// Where the top left of a face is, and the name from there
export interface Place {
    fontSize: number;
    nameX: number;
    nameY: number;
    size: number;
    x: number;
    y: number;
}

// Rows from the top of a room, with the faces at the bottom of their row and the same space around each
export const placeSeats = <T extends Person>(
    { fontSize: rowFontSize, gap, rows }: Seating<T>,
    { left, top, width }: { left: number; top: number; width: number },
    measure: Measure,
) => {
    const places: { person: T; place: Place }[] = [];
    let y = top;
    for (const row of rows) {
        const height = Math.max(...row.map(({ size }) => size));
        const space = (width - row.reduce((sum, seat) => sum + seat.width, 0)) / (row.length + 1);
        let x = left;
        for (const { fontSize, person, size, width } of row) {
            x += space;
            const nameX = (size - measure(person.name, fontSize)) / 2;
            const nameY = size + NAME_GAP;
            const place = { fontSize, nameX, nameY, size, x: x + (width - size) / 2 };
            places.push({ person, place: { ...place, y: y + height - size } });
            x += width;
        }
        y += height + NAME_GAP + rowFontSize * NAME_LINE + gap;
    }
    return { bottom: y - gap, places };
};

// Words in centred lines, each from its left and by the number of its line
export const centerWords = (widths: number[], width: number) => {
    const lines: number[][] = [[]];
    let left = width;
    widths.forEach((word, i) => {
        if (word > left && lines.at(-1)!.length) {
            lines.push([]);
            left = width;
        }
        lines.at(-1)!.push(i);
        left -= word;
    });
    return lines.flatMap((line, lineNumber) => {
        let x = (width - line.reduce((sum, i) => sum + widths[i], 0)) / 2;
        return line.map((i) => {
            const place = { line: lineNumber, x };
            x += widths[i];
            return place;
        });
    });
};

// How many words there is space for in `lines` centred lines. `first` is always there, and `more` if
// some are left out.
export const fitWords = (
    words: number[],
    { first, lines, more, width }: { first: number; lines: number; more: number; width: number },
) => {
    const fits = (widths: number[]) => centerWords(widths, width).at(-1)!.line < lines;
    if (fits([first, ...words])) return words.length;
    let count = words.length - 1;
    while (count > 0 && !fits([first, ...words.slice(0, count), more])) count--;
    return count;
};
