// Draws a clean shape again with an unsteady hand. Several takes of one shape are a line that trembles.

type Point = [x: number, y: number];

// Different for every shape and take, but always the same for the same one
const createRandom = (key: string) => {
    let seed = 0;
    for (const char of key) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) | 0;
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
        return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
    };
};

// The corners of the lines, and enough points on the curves. Knows absolute M, L, H, V, C, S, Q and Z.
const toLines = (path: string, step: number): { isClosed: boolean; points: Point[] }[] => {
    const lines: { isClosed: boolean; points: Point[] }[] = [];
    let at: Point = [0, 0];
    // Where a smooth curve goes on from
    let handle: Point | undefined;
    const lineTo = (x: number, y: number) => {
        lines.at(-1)!.points.push([x, y]);
        at = [x, y];
        handle = undefined;
    };
    const curveTo = ([x1, y1]: Point, [x2, y2]: Point, [x3, y3]: Point) => {
        const [x0, y0] = at;
        const length =
            Math.hypot(x1 - x0, y1 - y0) +
            Math.hypot(x2 - x1, y2 - y1) +
            Math.hypot(x3 - x2, y3 - y2);
        const count = Math.max(2, Math.ceil(length / step));
        for (let i = 1; i <= count; i++) {
            const t = i / count;
            const [a, b, c, d] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
            lineTo(a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3);
        }
        handle = [x2, y2];
    };
    for (const [, command, rest] of path.matchAll(/([A-Z])([^A-Z]*)/g)) {
        const n = (rest.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
        switch (command) {
            case 'C':
                for (let i = 0; i < n.length; i += 6) {
                    curveTo([n[i], n[i + 1]], [n[i + 2], n[i + 3]], [n[i + 4], n[i + 5]]);
                }
                break;
            case 'H':
                n.forEach((x) => lineTo(x, at[1]));
                break;
            case 'L':
                for (let i = 0; i < n.length; i += 2) lineTo(n[i], n[i + 1]);
                break;
            case 'M':
                lines.push({ isClosed: false, points: [] });
                for (let i = 0; i < n.length; i += 2) lineTo(n[i], n[i + 1]);
                break;
            case 'Q':
                for (let i = 0; i < n.length; i += 4) {
                    const [x, y] = [n[i] * 2, n[i + 1] * 2];
                    curveTo(
                        [(at[0] + x) / 3, (at[1] + y) / 3],
                        [(n[i + 2] + x) / 3, (n[i + 3] + y) / 3],
                        [n[i + 2], n[i + 3]],
                    );
                    handle = undefined;
                }
                break;
            case 'S':
                for (let i = 0; i < n.length; i += 4) {
                    const first: Point = handle
                        ? [2 * at[0] - handle[0], 2 * at[1] - handle[1]]
                        : at;
                    curveTo(first, [n[i], n[i + 1]], [n[i + 2], n[i + 3]]);
                }
                break;
            case 'V':
                n.forEach((y) => lineTo(at[0], y));
                break;
            case 'Z': {
                const line = lines.at(-1)!;
                const [x, y] = line.points[0];
                if (at[0] !== x || at[1] !== y) lineTo(x, y);
                line.isClosed = true;
                break;
            }
        }
    }
    return lines;
};

// `size` is that of the sheet the shape is on, and `strength` how far the hand strays
export const redraw = (path: string, take: number, size: number, strength = 1) => {
    const random = createRandom(`${path}${take}`);
    const unit = size / 64;
    const step = 1.5 * unit;
    let drawing = '';
    for (const { isClosed, points } of toLines(path, step)) {
        const lengths = points.map((point, i) =>
            i ? Math.hypot(point[0] - points[i - 1][0], point[1] - points[i - 1][1]) : 0,
        );
        const total = lengths.reduce((sum, length) => sum + length, 0);
        // Small shapes would fall apart
        const reach = Math.min(1, total / unit / 46) * 0.62 * unit * strength;
        const phases = Array.from({ length: 6 }, () => random() * 2 * Math.PI);
        const waves = [13.5 + random() * 6, 25.5 + random() * 12, 46.5 + random() * 13.5].map(
            (length) => (2 * Math.PI) / (length * unit),
        );
        const stray = (at: number, i: number) =>
            reach *
            (0.3 * Math.sin(at * waves[0] + phases[i]) +
                0.55 * Math.sin(at * waves[1] + phases[i + 1]) +
                0.7 * Math.sin(at * waves[2] + phases[i + 2]));
        let at = 0;
        const add = (x: number, y: number) => {
            const isFirst = at === 0;
            drawing += `${isFirst ? 'M' : 'L'}${(x + stray(at, 0)).toFixed(2)} ${(y + stray(at, 3)).toFixed(2)}`;
        };
        points.forEach(([x, y], i) => {
            if (!i) return add(x, y);
            const [x0, y0] = points[i - 1];
            const count = Math.ceil(lengths[i] / step);
            const start = at;
            for (let k = 1; k <= count; k++) {
                at = start + (lengths[i] * k) / count;
                add(x0 + ((x - x0) * k) / count, y0 + ((y - y0) * k) / count);
            }
            return undefined;
        });
        // A hand never comes back to exactly where it started, so it goes on a little further
        if (isClosed && total > 20 * unit) {
            const next = points.findIndex((_, i) => i > 0 && lengths[i] > 0);
            const [[x0, y0], [x, y]] = [points[0], points[next]];
            const part = Math.min(1, (1.4 * unit) / lengths[next]);
            at += part * lengths[next];
            add(x0 + (x - x0) * part, y0 + (y - y0) * part);
        }
    }
    return drawing;
};
