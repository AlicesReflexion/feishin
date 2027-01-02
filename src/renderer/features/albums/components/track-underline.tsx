import { useEffect, useState } from 'react';

import styles from './track-underline.module.css';

import { useElementSize } from '/@/shared/hooks/use-element-size';

interface Underline {
    ease: string;
    // One entry per time the pen touches the paper: how long it takes, and its path.
    // A whole underline, pen lifts included, takes at most 300 ms.
    // x is a percentage of the title's width plus an optional offset in px, so sweeps
    // stretch with the title while hooks and loops keep their size. y is in px, 0 to 10.
    strokes: [ms: number, path: string][];
    width: number;
}

const FLICK = 'cubic-bezier(0.3, 0, 0.2, 1)';
const STEADY = 'cubic-bezier(0.45, 0.1, 0.6, 0.95)';
const HASTY = 'cubic-bezier(0.1, 0.6, 0.3, 1)';
const HESITANT = 'cubic-bezier(0.7, 0, 0.3, 1)';

const UNDERLINES: Underline[] = [
    // A plain sweep
    { ease: FLICK, strokes: [[190, 'M-2 5C25% 2 65% 2 100%+3 4']], width: 1.8 },
    // Sagging
    { ease: STEADY, strokes: [[215, 'M0 1C28% 8 70% 9 100%+3 0.5']], width: 1.7 },
    // Flicked up as the pen leaves
    {
        ease: HASTY,
        strokes: [[185, 'M-1 6C35% 4 75% 6 100%-6 5C100%+1 4 100%+6 2 100%+9 -2']],
        width: 1.9,
    },
    // A slow wave
    {
        ease: STEADY,
        strokes: [[255, 'M-2 5C10% 0 20% 0 30% 4S52% 9 62% 4.5S86% 0 100%+2 4']],
        width: 1.7,
    },
    // Two lines
    {
        ease: FLICK,
        strokes: [
            [130, 'M0 1.5C35% 0 70% 3 100%+1 1'],
            [110, 'M5 7C40% 5 70% 8 100%-3 5.5'],
        ],
        width: 1.5,
    },
    // Out and back in one go
    {
        ease: STEADY,
        strokes: [[265, 'M-2 2.5C40% 0 80% 2 100%+3 1C80% 4 50% 5 28% 8.5']],
        width: 1.6,
    },
    // Scrubbed three times
    {
        ease: HESITANT,
        strokes: [
            [290, 'M0 1.5C40% -0.5 80% 0 100%+2 0.5C75% 3 35% 3 5% 5C40% 3.5 75% 5 100%-6 8.5'],
        ],
        width: 1.5,
    },
    // Small even ripples
    {
        ease: 'linear',
        strokes: [
            [
                270,
                'M0 4Q5% 0.5 10% 4T20% 4T30% 4.3T40% 3.8T50% 4T60% 4.4T70% 4T80% 3.7T90% 4T100% 4',
            ],
        ],
        width: 1.6,
    },
    // Lifted halfway
    {
        ease: FLICK,
        strokes: [
            [110, 'M-2 4C20% 2.5 35% 3 47% 5'],
            [110, 'M52% 3.5C70% 2 85% 3 100%+3 3.5'],
        ],
        width: 1.9,
    },
    // Curls around at the end
    {
        ease: STEADY,
        strokes: [
            [
                270,
                'M-2 3C40% 1 75% 1.5 100%-4 2.5C100%+7 4 100%+10 10 100%+4 10C100%-3 10 100%+1 3 100%+13 1.5',
            ],
        ],
        width: 1.6,
    },
    // A loop in the middle
    {
        ease: STEADY,
        strokes: [
            [
                280,
                'M-2 3C20% 1 38% 1.5 50%-5 2.5C50%+8 4 50%+9 10 50%+2 10C50%-6 10 50%-4 4 50%+9 2.5C70% 1 85% 1.5 100%+3 3',
            ],
        ],
        width: 1.6,
    },
    // Hooked down at the end
    {
        ease: HASTY,
        strokes: [[200, 'M-1 3C30% 4.5 70% 1.5 100% 2.5Q100%+6 3 100%+1 8']],
        width: 1.8,
    },
    // Starts with a crook
    { ease: STEADY, strokes: [[215, 'M4 0C-3 1 -4 6.5 5 6C35% 5 70% 3.5 100%+2 5']], width: 1.8 },
    // Dashed off, rising
    { ease: HASTY, strokes: [[160, 'M-3 7Q50% 5 100%+5 1.5']], width: 2.1 },
    // Dashed off, falling
    { ease: HASTY, strokes: [[160, 'M-1 1.5Q45% 2 100%+3 6.5']], width: 2 },
    // Runs out into two dots
    {
        ease: FLICK,
        strokes: [
            [160, 'M-1 4C25% 2.5 50% 5 78% 3.5'],
            [20, 'M85% 3.5L85%+2 3.8'],
            [20, 'M93% 3.8L93%+2 3.4'],
        ],
        width: 2,
    },
    // Three lines, each shorter
    {
        ease: FLICK,
        strokes: [
            [110, 'M-1 1C40% 0 70% 1.5 100%+1 0.5'],
            [85, 'M12% 4.4C45% 3.4 65% 4.8 88% 3.8'],
            [60, 'M28% 7.8C45% 7 60% 8 71% 7.2'],
        ],
        width: 1.4,
    },
    // Two lines that cross
    {
        ease: HASTY,
        strokes: [
            [120, 'M-3 2C40% 2.5 70% 5 100%+2 7'],
            [120, 'M-1 7C35% 6.5 70% 3.5 100%+5 1'],
        ],
        width: 1.6,
    },
    // Three dashes
    {
        ease: FLICK,
        strokes: [
            [70, 'M-1 4.5Q15% 2.5 29% 4'],
            [70, 'M36% 3.5Q50% 2.5 64% 4.5'],
            [70, 'M71% 4Q85% 2 100%+2 3'],
        ],
        width: 2,
    },
    // Nervous at first, then settles
    {
        ease: HASTY,
        strokes: [
            [
                265,
                'M0 4C3% -1 6% -1 9% 4S15% 8 18% 4S25% 1.5 28% 4S35% 6 41% 4.5C60% 3 80% 3.5 100%+3 4',
            ],
        ],
        width: 1.6,
    },
    // Calm at first, then wobbles
    {
        ease: STEADY,
        strokes: [
            [265, 'M-3 4C20% 3 40% 3.5 59% 4.5S70% 6 74% 4S80% 1 84% 4S90% 8 93% 4S98% 0 100%+4 3'],
        ],
        width: 1.6,
    },
    // An arch
    { ease: STEADY, strokes: [[210, 'M-1 8C25% -1 75% -1 100%+1 7']], width: 1.7 },
    // One long tilde
    { ease: STEADY, strokes: [[230, 'M-2 7C25% -7 62% 15 100%+5 0.5']], width: 1.9 },
    // Turns under itself
    {
        ease: STEADY,
        strokes: [
            [270, 'M-2 2.5C40% 1 75% 2 100%-2 1.5C100%+9 1 100%+8 7 100%-6 7C84% 7 72% 6 60% 7.5'],
        ],
        width: 1.7,
    },
];

const PEN_LIFT_MS = 20;

// The last underline drawn. Coming back to a track that is still current finds the same ink,
// already dry; the next track gets a different one.
let last = { index: Math.floor(Math.random() * UNDERLINES.length), trackKey: '' };

const draw = (trackKey: string) => {
    if (trackKey === last.trackKey) return { dry: true, index: last.index };
    const step = 1 + Math.floor(Math.random() * (UNDERLINES.length - 1));
    return { dry: false, index: (last.index + step) % UNDERLINES.length };
};

const fit = (path: string, width: number) =>
    path.replace(/([\d.]+)%([+-]\d+)?/g, (_, percent, offset) =>
        String((percent / 100) * width + Number(offset ?? 0)),
    );

interface PenUnderlineProps {
    // Without being drawn while you look
    dry?: boolean;
    // Any number. The same one is always the same line.
    index: number;
}

export const PenUnderline = ({ dry, index }: PenUnderlineProps) => {
    const { ref, width } = useElementSize<HTMLSpanElement>();
    const { ease, strokes, width: strokeWidth } = UNDERLINES[index % UNDERLINES.length];

    return (
        <span aria-hidden className={styles.underline} data-dry={dry || undefined} ref={ref}>
            {width > 0 && (
                <svg strokeWidth={strokeWidth}>
                    {strokes.map(([ms, path], stroke) => (
                        <path
                            d={fit(path, width)}
                            key={path}
                            pathLength={1}
                            style={{
                                animationDelay: `${strokes
                                    .slice(0, stroke)
                                    .reduce((sum, [before]) => sum + before + PEN_LIFT_MS, 0)}ms`,
                                animationDuration: `${ms}ms`,
                                animationTimingFunction: ease,
                            }}
                        />
                    ))}
                </svg>
            )}
        </span>
    );
};

export const TrackUnderline = ({ trackKey }: { trackKey: string }) => {
    const [{ dry, index }] = useState(() => draw(trackKey));

    useEffect(() => {
        last = { index, trackKey };
    }, [index, trackKey]);

    return <PenUnderline dry={dry} index={index} />;
};
