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

// Of the 112 units that a sleeve is wide
const FRAMES = [
    // Round once, and a little past the start
    'M4 7Q55 1 108 5Q112 58 107 108Q55 112 5 107Q1 55 4 4',
    // From the bottom, and past the start there
    'M6 111Q1 60 5 4Q60 8 109 3Q106 55 110 106Q50 104 1 109',
    // Without lifting the pen in the corners
    'M9 4C40 2 78 3 101 4Q109 5 108 13C110 45 109 75 107 101Q106 108 98 108C70 110 35 109 11 107Q4 106 4 98C2 70 3 35 5 11Q6 3 17 3',
    // Four lines that cross in the corners
    'M0 6Q55 3 112 7M106 0Q109 55 105 112M112 106Q55 109 1 105M6 112Q3 55 7 1',
    // Two halves
    'M5 4Q3 60 6 107Q60 110 110 106M2 7Q50 3 107 5Q110 50 107 111',
    // Not quite closed
    'M17 5Q60 2 108 6Q105 60 109 107Q55 105 4 109Q6 60 3 15',
    // A loop in one corner
    'M4 4Q55 6 100 3C114 1 116 14 107 14C101 14 104 6 108 2Q111 60 106 108Q55 106 5 109Q2 55 6 1',
    // With an unsteady hand
    'M4 6C25 2 40 8 60 4S95 7 108 4C111 25 104 45 108 62S110 95 107 108C85 111 70 104 50 108S20 105 5 108C1 85 8 70 4 48S6 20 3 3',
    // The bottom twice
    'M5 5Q55 2 108 6Q110 58 107 105Q55 108 4 105Q2 55 6 2M9 110Q55 112 102 109',
    // One side twice
    'M6 5Q58 3 107 4Q109 55 108 107Q58 106 5 108Q2 58 4 3Q9 50 7 101',
    // Leaning over
    'M9 3Q60 6 111 5Q107 60 105 109Q55 107 2 107Q4 50 11 0',
    // Round sides
    'M6 6Q56-1 106 5Q114 56 106 106Q56 113 6 107Q-2 56 5 5',
    // Hollow sides
    'M2 3Q56 9 110 4Q103 56 109 109Q56 103 3 108Q9 56 2 1',
    // In a hurry
    'M12 7Q60 3 107 7Q110 60 107 106Q60 109 6 107Q3 60 4 10Q5 3 27 1',
];

// Where a sleeve has its place while it isn't there, drawn by hand
export const EMPTY_SLEEVES = FRAMES.map((path) =>
    path.replace(/-?[\d.]+/g, (v) => ` ${((Number(v) / 112 - 0.5) * (SLEEVE - 2)).toFixed(1)}`),
);

// Picks what a step looks like at random, but always the same
export const seedOf = ({ id }: TrailStep) => {
    let seed = 2166136261;
    for (const letter of id) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
    return (seed ^ (seed >>> 15)) >>> 0;
};
