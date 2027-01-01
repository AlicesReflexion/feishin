import { PEN_STROKES } from '/@/renderer/features/shared/components/handwriting/pen-strokes';

export const PEN_FONT = "'IZUMOJI Rangai', 'Playpen Sans Slanted', cursive";

// All lengths are in thousandths of an em, with the start of the letter on the baseline at 0,0
export interface PenStroke {
    // How far along it the pen is over time, as a CSS easing
    easing: string;
    length: number;
    path: string;
    // In milliseconds
    time: number;
    // Of a line that covers all of it
    width: number;
}

type Point = [x: number, y: number];

// The font is drawn this large to follow its lines, with room for what sticks out of a letter
const SIZE = 240;
const UNIT = 1000 / SIZE;
const LEFT = 48;
const BASELINE = 240;
const WIDTH = 336;
const HEIGHT = 324;
// Of the points in PEN_STROKES
const EM = 190;
// Half the usual thickness of a line, in pixels
const PEN_RADIUS = 5.9;
// Turns the way of the pen into time. Measured, so that it writes 13 average letters in a second.
const MS_PER_UNIT = 0.0334;

const NEIGHBORS = [-1, 1, -WIDTH, WIDTH, -WIDTH - 1, -WIDTH + 1, WIDTH - 1, WIDTH + 1];
const xOf = (i: number) => i % WIDTH;
const yOf = (i: number) => Math.floor(i / WIDTH);
// Squared, as this runs for every pixel
const distance = (i: number, j: number) => (xOf(i) - xOf(j)) ** 2 + (yOf(i) - yOf(j)) ** 2;

let canvas: CanvasRenderingContext2D | null = null;
const getCanvas = () => {
    if (canvas) return canvas;
    const element = document.createElement('canvas');
    element.width = WIDTH;
    element.height = HEIGHT;
    canvas = element.getContext('2d', { willReadFrequently: true })!;
    return canvas;
};

// The pixels of a letter, and what a step of the pen costs on each: the closer to the edge, the more
const drawLetter = (letter: string) => {
    const context = getCanvas();
    context.clearRect(0, 0, WIDTH, HEIGHT);
    context.font = `${SIZE}px ${PEN_FONT}`;
    context.fillText(letter, LEFT, BASELINE);
    const { data } = context.getImageData(0, 0, WIDTH, HEIGHT);

    const ink: number[] = [];
    const nearest = new Int32Array(WIDTH * HEIGHT).fill(-1);
    const depth = new Float64Array(WIDTH * HEIGHT);
    for (let i = 0; i < nearest.length; i++) {
        if (data[i * 4 + 3] > 110) ink.push(i);
        else nearest[i] = i;
    }
    const spread = (pixels: number[], offsets: number[]) => {
        for (const i of pixels) {
            for (const offset of offsets) {
                const edge = nearest[i + offset];
                if (edge < 0) continue;
                const far = distance(i, edge);
                if (nearest[i] >= 0 && far >= depth[i]) continue;
                nearest[i] = edge;
                depth[i] = far;
            }
        }
    };
    const before = [-1, -WIDTH, -WIDTH - 1, -WIDTH + 1];
    spread(ink, before);
    spread(
        [...ink].reverse(),
        before.map((offset) => -offset),
    );
    spread(ink, before);
    const cost = new Float64Array(WIDTH * HEIGHT);
    for (const i of ink) {
        depth[i] = Math.sqrt(depth[i]);
        cost[i] = 1 + (PEN_RADIUS / depth[i]) ** 2.5;
    }
    return { cost, depth, ink };
};

// The way through the ink from one pixel to another that keeps to the middle of the line
const findRoute = (cost: Float64Array, start: number, end: number) => {
    const costs = new Float64Array(cost.length).fill(Infinity);
    const from = new Int32Array(cost.length);
    costs[start] = 0;
    // Pixels by the whole part of their cost
    const open: number[][] = [[start]];
    for (let step = 0; step < open.length; step++) {
        // It grows while the loop runs
        for (const i of open[step] ?? []) {
            if (Math.floor(costs[i]) !== step) continue;
            if (i === end) {
                const route = [end];
                while (route.at(-1) !== start) route.push(from[route.at(-1)!]);
                return route.reverse();
            }
            for (const offset of NEIGHBORS) {
                const next = i + offset;
                if (!cost[next]) continue;
                const isStraight = Math.abs(offset) === 1 || Math.abs(offset) === WIDTH;
                const total = costs[i] + (cost[i] + cost[next]) * (isStraight ? 2 : 2.83);
                if (total >= costs[next]) continue;
                costs[next] = total;
                from[next] = i;
                (open[Math.floor(total)] ??= []).push(next);
            }
        }
    }
    return [start, end];
};

const smooth = (points: Point[]) =>
    points
        .map((_, i): Point => {
            let [x, y, sum] = [0, 0, 0];
            for (let offset = -3; offset <= 3; offset++) {
                const weight = Math.exp((-offset * offset) / 3.5);
                const point = points[Math.max(0, Math.min(points.length - 1, i + offset))];
                x += point[0] * weight;
                y += point[1] * weight;
                sum += weight;
            }
            return [x / sum, y / sum];
        })
        .filter((_, i) => i % 3 === 0 || i === points.length - 1);

// Slower in tight curves and at both ends, as a hand is
const toStroke = (points: Point[], width: number): PenStroke => {
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
        const [[x1, y1], [x2, y2]] = [points[i - 1], points[i]];
        lengths.push(lengths[i - 1] + Math.hypot(x2 - x1, y2 - y1));
    }
    const length = lengths.at(-1)!;
    const slowness = points.map(([x, y], i) => {
        const [x1, y1] = points[Math.max(0, i - 3)];
        const [x2, y2] = points[Math.min(points.length - 1, i + 3)];
        const isEnd = i === 0 || i === points.length - 1;
        const turn = isEnd ? 0 : Math.atan2(y2 - y, x2 - x) - Math.atan2(y - y1, x - x1);
        return (
            1 +
            1.1 * Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) +
            0.9 * Math.exp(-lengths[i] / 45) +
            0.6 * Math.exp((lengths[i] - length) / 45)
        );
    });
    const times = [0];
    for (let i = 1; i < points.length; i++) {
        const mean = (slowness[i] + slowness[i - 1]) / 2;
        times.push(times[i - 1] + (lengths[i] - lengths[i - 1]) * mean);
    }
    const time = times.at(-1)!;
    const stops = lengths.map(
        (at, i) => `${(at / length).toFixed(4)} ${((times[i] / time) * 100).toFixed(2)}%`,
    );
    return {
        easing: `linear(${stops.join(', ')})`,
        length,
        path: `M${points.map((point) => point.map((v) => v.toFixed(1)).join(' ')).join('L')}`,
        time: Math.max(time, 60) * MS_PER_UNIT,
        width,
    };
};

const traceLetter = (letter: string, strokes: string): PenStroke[] => {
    const { cost, depth, ink } = drawLetter(letter);
    if (!ink.length) return [];
    // The closest pixel of ink, rather one in the middle of the line
    const snap = (point: string) => {
        const [x, y] = point.split(',').map(Number);
        const target: Point = [(x * SIZE) / EM + LEFT, (y * SIZE) / EM + BASELINE];
        const farness = (i: number) => (xOf(i) - target[0]) ** 2 + (yOf(i) - target[1]) ** 2;
        let min = Infinity;
        for (const i of ink) min = Math.min(min, farness(i));
        let [best, bestScore] = [ink[0], -Infinity];
        for (const i of ink) {
            const far = farness(i);
            if (far >= min + 25) continue;
            const score = depth[i] * 2 - Math.sqrt(far);
            if (score <= bestScore) continue;
            best = i;
            bestScore = score;
        }
        return best;
    };

    const paths = strokes.split('|').map((stroke) => {
        const pixels = stroke.split(' ').map(snap);
        const route = [pixels[0]];
        for (let i = 1; i < pixels.length; i++) {
            if (pixels[i] === pixels[i - 1]) continue;
            route.push(...findRoute(cost, pixels[i - 1], pixels[i]).slice(1));
        }
        const points = route.map((i): Point => [xOf(i), yOf(i)]);
        // A dot
        if (points.length < 2) {
            const [[x, y]] = points;
            return [[x, y - 1] as Point, [x, y + 1] as Point];
        }
        return smooth(points);
    });

    // Each has to be as wide as it takes to reach all ink that is closest to it. In flat lists, as
    // this compares every pixel with every point.
    const radii = paths.map(() => 5);
    const xs = Float64Array.from(paths.flat(), ([x]) => x);
    const ys = Float64Array.from(paths.flat(), ([, y]) => y);
    const owners = paths.flatMap((points, path) => points.map(() => path));
    for (const i of ink) {
        const [x, y] = [xOf(i), yOf(i)];
        let [closest, min] = [0, Infinity];
        for (let j = 0; j < xs.length; j++) {
            const far = (xs[j] - x) * (xs[j] - x) + (ys[j] - y) * (ys[j] - y);
            if (far >= min) continue;
            min = far;
            closest = j;
        }
        radii[owners[closest]] = Math.max(radii[owners[closest]], Math.sqrt(min));
    }
    return paths.map((points, i) =>
        toStroke(
            points.map(([x, y]): Point => [(x - LEFT + 0.5) * UNIT, (y - BASELINE + 0.5) * UNIT]),
            (2 * radii[i] + 3) * UNIT + 14,
        ),
    );
};

const letters = new Map<string, PenStroke[]>();

// Before anything else here and in note-layout.ts, which remember what they find out about letters.
// The strokes only fit those of this font.
let isInstalled = false;
export const loadPenFont = async () => {
    const [face] = await document.fonts.load(`40px 'IZUMOJI Rangai'`).catch(() => []);
    // The other one is for letters that have no strokes
    await document.fonts.load(`40px 'Playpen Sans Slanted'`).catch(() => undefined);
    isInstalled = face?.status === 'loaded';
};

// None if it isn't known how to write it
export const getStrokes = (letter: string): PenStroke[] => {
    const points = isInstalled && PEN_STROKES[letter];
    if (!points) return [];
    const known = letters.get(letter);
    if (known) return known;
    const strokes = traceLetter(letter, points);
    letters.set(letter, strokes);
    return strokes;
};

// The first letter of a text whose strokes have yet to be found
export const findNewLetter = (text: string) =>
    isInstalled
        ? [...text].find((letter) => PEN_STROKES[letter] && !letters.has(letter))
        : undefined;

// Finding the strokes of a letter takes longer than a frame, so this does it before they are needed
export const prepareLetters = (text: string) => {
    const waiting = [...new Set(text)];
    const next = () => {
        const letter = waiting.pop();
        if (!letter) return;
        getStrokes(letter);
        window.requestIdleCallback?.(next);
    };
    window.requestIdleCallback?.(next);
};
