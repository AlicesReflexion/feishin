import { getSongYear } from '/@/renderer/features/songs/components/trail/trail-notes';
import { TrailStep } from '/@/renderer/features/songs/store/trail.store';

// Every song has a sleeve on the line, at its year from left to right, and one row below the last.
// All of it is in pixels, and in a row the middle of its sleeve is at 0.
export const ROW = 178;
export const SLEEVE = 84;

const FIRST_YEAR = 1955;
const EDGE = 54;
// Between a sleeve and the line, or what is written next to it
const GAP_ABOVE = 9;
const GAP_BELOW = 8;
// What fits between two sleeves
export const MAX_NOTE_HEIGHT = ROW - SLEEVE - GAP_ABOVE - GAP_BELOW;
// Two years so close that the line goes straight down
const NEAR = 60;

export interface NotePlace {
    // From the end of the line to the note
    gap: number;
    // In the bow of the line, instead of on the other side of it
    isInside: boolean;
    isLeft: boolean;
    room: number;
}

export const createAxis = (width: number, lastYear = new Date().getFullYear() + 1) => {
    const scale = (width - 2 * EDGE) / (lastYear - FIRST_YEAR);
    const xOf = (year: number) =>
        EDGE + (Math.min(lastYear, Math.max(FIRST_YEAR, year)) - FIRST_YEAR) * scale;
    const step = scale * 10 < 44 ? 20 : 10;
    const decades: { x: number; year: number }[] = [];
    for (let year = 1960; year <= lastYear; year += step) decades.push({ x: xOf(year), year });
    return { decades, width, xOf };
};

export type Axis = ReturnType<typeof createAxis>;

// A song without a year goes below the one before it
export const placeSteps = (steps: TrailStep[], { width, xOf }: Axis) => {
    const first = steps.map(({ song }) => getSongYear(song)).find((year) => year);
    let x = first ? xOf(first) : width / 2;
    return steps.map(({ song }) => {
        const year = getSongYear(song);
        if (year) x = xOf(year);
        return x;
    });
};

// From one sleeve to the next, in the row of the first
export const drawLink = (x1: number, x2: number) => {
    const [y1, y2] = [SLEEVE / 2 + GAP_BELOW, ROW - SLEEVE / 2 - GAP_ABOVE];
    const [width, height] = [x2 - x1, y2 - y1];
    const points =
        Math.abs(width) < NEAR
            ? [x1 + 9, y1 + height * 0.33, x2 - 9, y1 + height * 0.66]
            : [x1 + width * 0.03, y1 + height * 0.62, x2 - width * 0.02, y1 + height * 0.02];
    return `M${x1} ${y1}C${points.join(' ')} ${x2} ${y2}`;
};

// Where a note fits best that would be this wide in one line
export const placeNote = (
    x1: number,
    x2: number,
    { width }: Axis,
    noteWidth: number,
    hasLine: boolean,
): NotePlace => {
    const distance = x2 - x1;
    const isNear = Math.abs(distance) < NEAR || !hasLine;
    const inner = isNear ? 28 : Math.max(48, Math.abs(distance) * 0.2);
    const place = (isLeft: boolean, gap: number, isInside = false): NotePlace => ({
        gap,
        isInside,
        isLeft,
        room: (isLeft ? x2 : width - x2) - gap,
    });
    // Rather towards the middle, or in the bow of the line
    const isRight = isNear ? x2 > width / 2 : distance > 0;
    const places = [place(isRight, inner, !isNear), place(!isRight, 28)];
    return (
        places.find(({ room }) => room >= noteWidth) ??
        places.reduce((best, other) => (other.room > best.room ? other : best))
    );
};

export const positionNote = (
    { gap, isInside, isLeft }: NotePlace,
    x2: number,
    { width }: Axis,
    note: { height: number; width: number },
) => {
    const x = isLeft ? x2 - gap - note.width : x2 + gap;
    const [y1, y2] = [SLEEVE / 2 + GAP_BELOW, ROW - SLEEVE / 2 - GAP_ABOVE];
    const middle = isInside ? y1 + (y2 - y1) * 0.74 : (y1 + y2) / 2 + 2;
    return {
        x: Math.max(0, Math.min(width - note.width, x)),
        y: middle - note.height / 2,
    };
};

// Where the sleeve that plays has its place, drawn by hand
export const EMPTY_SLEEVE = (() => {
    const at = (x: number, y: number) =>
        [x, y].map((v) => ((v / 112 - 0.5) * (SLEEVE - 2)).toFixed(1)).join(' ');
    return `M${at(4, 7)}Q${at(55, 1)} ${at(108, 5)}Q${at(112, 58)} ${at(107, 108)}Q${at(55, 112)} ${at(5, 107)}Q${at(1, 55)} ${at(4, 4)}`;
})();
