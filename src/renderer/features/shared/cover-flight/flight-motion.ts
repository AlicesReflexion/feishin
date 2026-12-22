// The motion of a flight. X, Y and turning each follow their own curve, but all of them run for the
// whole flight and get to their end early by standing still, so that a reversed flight takes the
// same way back.
export const FLIGHT_MS = 1000;
// Nothing can start at full speed
const LAUNCH_MS = 40;
const SAMPLES = 100;

type Curve = [x1: number, y1: number, x2: number, y2: number];

const curves: Record<'scale' | 'x' | 'y', { curve: Curve; ms: number }> = {
    scale: { curve: [0.4, 0.4, 0.55, 1], ms: 1000 },
    x: { curve: [0.6, 0.6, 0.6, 1], ms: 880 },
    y: { curve: [0.1, 0.8, 0.2, 1], ms: 800 },
};

export function progress(channel: keyof typeof curves, ms: number) {
    const { curve, ms: end } = curves[channel];
    const travelled = ms < LAUNCH_MS ? ms ** 2 / (2 * LAUNCH_MS) : ms - LAUNCH_MS / 2;
    return bezier(curve, Math.min(1, travelled / (end - LAUNCH_MS / 2)));
}

function bezier([x1, y1, x2, y2]: Curve, x: number) {
    const at = (a: number, b: number, t: number) =>
        3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 30; i++) {
        const middle = (low + high) / 2;
        if (at(x1, x2, middle) < x) low = middle;
        else high = middle;
    }
    return at(y1, y2, (low + high) / 2);
}

// As CSS timing functions
export const easing = Object.fromEntries(
    Object.keys(curves).map((channel) => [
        channel,
        `linear(${Array.from({ length: SAMPLES + 1 }, (_, i) =>
            i === SAMPLES
                ? 1
                : progress(channel as keyof typeof curves, (i / SAMPLES) * FLIGHT_MS).toFixed(5),
        ).join()})`,
    ]),
) as Record<keyof typeof curves, string>;
