import type { Players } from '/@/renderer/features/classical/utils/piece-kinds';

// Who plays, as a seating plan seen from above. Shapes with a # are filled.
interface Stage {
    shapes: string[];
    sheet: [width: number, height: number];
}

const SMALL: Stage['sheet'] = [150, 83];
const LARGE: Stage['sheet'] = [264, 146];

const round = (value: number) => Number(value.toFixed(1));

// Points on a part of a circle, with their angles
const getArc = (x: number, y: number, radius: number, count: number, from: number, to: number) =>
    Array.from({ length: count }, (_, i) => {
        const angle = ((from + ((to - from) * i) / (count - 1)) * Math.PI) / 180;
        return { angle, x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) };
    });

const seat = (x: number, y: number, size = 3.4) => `#O ${round(x)} ${round(y)} ${size}`;

const grandPiano = (x: number, y: number, scale: number) => {
    const at = (dx: number, dy: number) => `${round(x + dx * scale)} ${round(y + dy * scale)}`;
    return [
        `#M${at(0, 0)}L${at(0, 34)}L${at(9, 34)}L${at(9, 0)}Z`,
        `M${at(9, 0)}L${at(34, 0)}C${at(50, 0)} ${at(52, 14)} ${at(40, 18)}C${at(28, 22)} ${at(28, 34)} ${at(16, 34)}L${at(9, 34)}Z`,
        `#O ${at(-8, 17)} ${round(4.5 * scale)}`,
    ];
};

const podium = (x: number, y: number) => `M${x - 6} ${y - 4}H${x + 6}V${y + 6}H${x - 6}Z`;

// Radius, number of chairs, and from where to where
type Row = [radius: number, count: number, from: number, to: number];
const orchestra = (x: number, y: number, rows: Row[]) =>
    rows.flatMap(([radius, count, from, to]) =>
        getArc(x, y, radius, count, from, to).map((chair) => seat(chair.x, chair.y)),
    );

const choir = (x: number, y: number, radius: number, count: number) =>
    [0, 1, 2, 3].flatMap((row) =>
        getArc(x, y, radius + row * 9, count + row * 2, 208, 332).map((place) =>
            seat(place.x, place.y, 2.8),
        ),
    );

// Chairs with their stands
const quartet = getArc(75, 75.5, 42, 4, 212, 328).flatMap(({ angle, x, y }) => {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    const end = (side: number) =>
        `${round(x - dx * 15 - dy * side)} ${round(y - dy * 15 + dx * side)}`;
    return [seat(x, y, 5.5), `M${end(6)}L${end(-6)}`];
});

const loudspeaker = (side: -1 | 1) => {
    const x = (dx: number) => 75 + side * dx;
    return [
        `#M${x(62)} 21.5L${x(38)} 13.5L${x(32)} 31.5L${x(56)} 39.5Z`,
        `M${x(26)} 43.5C${x(18)} 49.5 ${x(14)} 57.5 ${x(14)} 65.5`,
    ];
};

export const STAGES: Record<Players, Stage> = {
    chamber: { shapes: quartet, sheet: SMALL },
    choir: { shapes: [...choir(132, 125, 52, 13), podium(132, 107)], sheet: LARGE },
    keyboard: {
        shapes: ['#M55 25.5H63V55.5H55Z', 'M63 25.5H119L105 39.5L71 55.5H63Z', seat(45, 41.5, 4.5)],
        sheet: SMALL,
    },
    orchestra: {
        shapes: [
            podium(132, 125),
            ...orchestra(132, 135, [
                [30, 6, 195, 345],
                [46, 10, 192, 348],
                [62, 14, 194, 346],
                [78, 17, 198, 342],
                [94, 19, 202, 338],
                [110, 20, 207, 333],
            ]),
        ],
        sheet: LARGE,
    },
    piano: { shapes: grandPiano(61, 19.5, 1.25), sheet: SMALL },
    tape: { shapes: [...loudspeaker(-1), ...loudspeaker(1)], sheet: SMALL },
    voice: { shapes: [...grandPiano(79, 21.5, 0.82), seat(43, 45.5, 5.5)], sheet: SMALL },
    voicesAndOrchestra: {
        shapes: [
            podium(132, 133),
            ...[-26, -12, 14, 28].map((dx) => seat(132 + dx, 119, 4)),
            ...orchestra(132, 145, [
                [46, 9, 196, 344],
                [62, 13, 196, 344],
                [78, 16, 200, 340],
            ]),
            ...choir(132, 147, 98, 21),
        ],
        sheet: LARGE,
    },
};
