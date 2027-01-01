import { useId, useLayoutEffect, useMemo, useRef } from 'react';

import { NoteLayout } from '/@/renderer/features/shared/components/handwriting/note-layout';
import { getStrokes, PEN_FONT } from '/@/renderer/features/shared/components/handwriting/pen';

const LIFT_MS = 15;
const WORD_MS = 42;
// A letter that the pen doesn't know appears within this time
const FADE_MS = 54;

interface HandwritingProps {
    className?: string;
    // Writes it letter by letter instead of just showing it
    isWriting?: boolean;
    note: NoteLayout;
    onWritten?: () => void;
    // How much faster than usual
    speed?: number;
}

// When the pen starts and ends each stroke of a note
const planStrokes = ({ letters }: NoteLayout) => {
    let time = 0;
    return letters.map((letter) => {
        const strokes = getStrokes(letter.character).map((stroke) => {
            const start = time;
            time += stroke.time + LIFT_MS;
            return { ...stroke, start };
        });
        const start = time;
        if (!strokes.length) time += FADE_MS;
        if (letter.isEndOfWord) time += WORD_MS;
        return { ...letter, start, strokes };
    });
};

// Text in the handwriting of IZUMOJI Rangai. The pen goes along the lines of each letter, and
// uncovers it.
export const Handwriting = ({
    className,
    isWriting,
    note,
    onWritten,
    speed = 1,
}: HandwritingProps) => {
    const id = useId();
    const ref = useRef<SVGSVGElement>(null);
    const onWrittenRef = useRef(onWritten);
    useLayoutEffect(() => {
        onWrittenRef.current = onWritten;
    });
    const letters = useMemo(
        () =>
            isWriting
                ? planStrokes(note)
                : note.letters.map((l) => ({ ...l, start: 0, strokes: [] })),
        [isWriting, note],
    );

    useLayoutEffect(() => {
        if (!isWriting || !ref.current) return undefined;
        const animations = letters.flatMap(({ start, strokes }, i) => {
            const letter = ref.current!.children[i];
            if (!strokes.length) {
                return letter.animate(
                    { opacity: [0, 1] },
                    { delay: start, duration: FADE_MS, fill: 'both' },
                );
            }
            return strokes.map(({ easing, length, start, time }, j) =>
                letter
                    .querySelectorAll('path')
                    [j].animate(
                        { strokeDashoffset: [length + 1, 0] },
                        { delay: start, duration: time, easing, fill: 'both' },
                    ),
            );
        });
        for (const animation of animations) animation.playbackRate = speed;
        let isOver = false;
        void Promise.all(animations.map(({ finished }) => finished))
            .then(() => !isOver && onWrittenRef.current?.())
            // It was removed
            .catch(() => undefined);
        return () => {
            isOver = true;
            animations.forEach((animation) => animation.cancel());
        };
    }, [isWriting, letters, speed]);

    return (
        <svg
            aria-label={note.text}
            className={className}
            height={note.height}
            ref={ref}
            role="img"
            width={note.width}
        >
            {letters.map(({ character, color, strokes, width, x, y }, i) => (
                <g
                    color={color}
                    key={i}
                    transform={`translate(${x} ${y}) scale(${note.size / 1000})`}
                >
                    {strokes.length > 0 && (
                        <mask
                            height={1700}
                            id={`${id}-${i}`}
                            maskUnits="userSpaceOnUse"
                            width={width + 600}
                            x={-300}
                            y={-1100}
                        >
                            {strokes.map((stroke, j) => (
                                <path
                                    d={stroke.path}
                                    fill="none"
                                    key={j}
                                    stroke="#fff"
                                    strokeDasharray={`${stroke.length} 9999`}
                                    strokeDashoffset={stroke.length + 1}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={stroke.width}
                                />
                            ))}
                        </mask>
                    )}
                    <text
                        fill="currentColor"
                        fontFamily={PEN_FONT}
                        fontSize={1000}
                        mask={strokes.length ? `url(#${id}-${i})` : undefined}
                    >
                        {character}
                    </text>
                </g>
            ))}
        </svg>
    );
};
