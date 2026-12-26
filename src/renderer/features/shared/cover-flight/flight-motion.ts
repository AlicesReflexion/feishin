// The motion of a flight. X, Y and scaling each follow their own curve, but all of them run for the
// whole flight and get to their end early by standing still, so that a reversed flight takes the
// same way back.
export const FLIGHT_MS = 600;
// Nothing can start at full speed
const LAUNCH_MS = 40;
const SAMPLES = 100;
// How many flights a style sits out. With only one, every way out could look the same as long as
// the way back differs.
const MEMORY = 3;

type Curve = [x1: number, y1: number, x2: number, y2: number];

interface Timing {
    curve: Curve;
    ms: number;
    // How far it goes past its place before it comes back, as a part of the whole
    overshoot?: number;
}

// One axis rushes ahead and bends the way into an arc. Then one of them can go a little too far, or
// the slower one swing out the other way first.
const STYLES = ['plain', 'leader overshoots', 'follower overshoots', 'follower swings out'];

const recent: string[] = [];

export type Motion = ReturnType<typeof createMotion>;

// A different one for every flight, for a cover that has to go this far
export function createMotion(distanceX: number, distanceY: number, random = Math.random) {
    const between = (min: number, max: number) => min + (max - min) * random();
    const distance = { x: Math.abs(distanceX), y: Math.abs(distanceY) };

    const choices = (['x', 'y'] as const)
        .flatMap((leader) => {
            const follower = leader === 'x' ? 'y' : 'x';
            // Without a leader that can be seen to move, swinging out would only look like a slow start
            const canSwing = distance[leader] * 2 >= distance[follower];
            return STYLES.filter((style) => canSwing || style !== 'follower swings out').map(
                (style) => ({ follower, id: `${leader} ${style}`, leader, style }) as const,
            );
        })
        .filter(({ id }) => !recent.includes(id));
    const { follower, id, leader, style } = choices[Math.floor(random() * choices.length)];
    recent.push(id);
    if (recent.length > MEMORY) recent.shift();

    // How far past its place, or the wrong way at first, as a part of the whole
    const swing = (axis: 'x' | 'y') =>
        Math.min(between(0.03, 0.07), between(14, 26) / Math.max(1, distance[axis]));

    const timings = {
        [follower]: {
            curve: [between(0.5, 0.65), between(0.5, 0.65), between(0.5, 0.65), 1],
            ms: between(510, 570),
        },
        [leader]: {
            curve: [between(0.08, 0.16), between(0.7, 0.85), between(0.2, 0.35), 1],
            ms: between(450, 520),
        },
        // Never past the end, where the cover would be drawn larger than its pixels
        scale: {
            curve: [between(0.3, 0.45), between(0.4, 0.5), between(0.45, 0.6), 1],
            ms: FLIGHT_MS,
        },
    } as Record<'scale' | 'x' | 'y', Timing>;
    if (style.endsWith('overshoots')) {
        const axis = style === 'leader overshoots' ? leader : follower;
        // There early, to have time for the way back
        Object.assign(timings[axis], { ms: between(380, 430), overshoot: swing(axis) });
    }
    if (style === 'follower swings out') {
        timings[follower] = {
            // The second number was fitted to give about that much
            curve: [between(0.4, 0.5), -0.1 - 4.7 * swing(follower), between(0.4, 0.5), 1],
            ms: between(540, 600),
        };
    }

    const progress = {
        scale: (ms: number) => at(timings.scale, ms),
        x: (ms: number) => at(timings.x, ms),
        y: (ms: number) => at(timings.y, ms),
    };
    return {
        // As CSS timing functions
        easing: {
            scale: toEasing(progress.scale),
            x: toEasing(progress.x),
            y: toEasing(progress.y),
        },
        progress,
        style: id,
    };
}

function at({ curve, ms: end, overshoot = 0 }: Timing, ms: number) {
    const travelled = ms < LAUNCH_MS ? ms ** 2 / (2 * LAUNCH_MS) : ms - LAUNCH_MS / 2;
    // Rises to 1 at two thirds of the flight, and is back at 0 without a jolt when it ends
    const part = ms / FLIGHT_MS;
    const bump = (part ** 4 * (1 - part) ** 2 * 729) / 16;
    return bezier(curve, Math.min(1, travelled / (end - LAUNCH_MS / 2))) + overshoot * bump;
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

const toEasing = (progress: (ms: number) => number) =>
    `linear(${Array.from({ length: SAMPLES + 1 }, (_, i) =>
        i === SAMPLES ? 1 : progress((i / SAMPLES) * FLIGHT_MS).toFixed(5),
    ).join()})`;
