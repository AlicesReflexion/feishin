import { ComponentProps, memo } from 'react';

import styles from './drawing.module.css';

import { redraw } from '/@/shared/components/icon/redraw';
import { Takes } from '/@/shared/components/icon/sketch';

const SHEET = 64;
// How far the handles of a curve are from its ends, for a quarter of a circle
const ROUND = 0.5523;

const toCircle = (shape: string) => {
    const [x, y, r] = shape.slice(2).split(' ').map(Number);
    const k = r * ROUND;
    return `M${x} ${y - r}C${x + k} ${y - r} ${x + r} ${y - k} ${x + r} ${y}S${x + k} ${y + r} ${x} ${y + r}S${x - r} ${y + k} ${x - r} ${y}S${x - k} ${y - r} ${x} ${y - r}Z`;
};

interface Take {
    line: string;
    wash: string;
}

const drawings = new Map<string[], Take[]>();

const draw = (shapes: string[], take: number): Take => {
    const takes = drawings.get(shapes) ?? [];
    drawings.set(shapes, takes);
    takes[take] ??= shapes.reduce<Take>(
        ({ line, wash }, shape) => {
            const isFilled = shape.startsWith('#');
            const clean = isFilled ? shape.slice(1) : shape;
            const path = redraw(clean.startsWith('O') ? toCircle(clean) : clean, take, SHEET);
            return { line: line + path, wash: isFilled ? wash + path : wash };
        },
        { line: '', wash: '' },
    );
    return takes[take];
};

// Ahead of time, one after the other while nothing else happens. Each takes a few milliseconds.
export const prepareDrawings = ([shapes, ...rest]: string[][]) => {
    if (!shapes) return;
    window.requestIdleCallback?.(() => {
        [0, 1, 2].forEach((take) => draw(shapes, take));
        prepareDrawings(rest);
    });
};

interface DrawingProps extends Omit<ComponentProps<'svg'>, 'height' | 'width'> {
    height?: number;
    // Clean ones: paths, or circles like "O 32 32 20". Those with a # before them are filled. The same
    // array every time, as what is made of it is kept.
    shapes: string[];
    // Of what the shapes are on, 64 by 64 if it isn't given
    sheet?: [width: number, height: number];
    width: number;
}

// Shapes by an unsteady hand. They tremble while something around them sets `--redraw`.
export const Drawing = memo(function Drawing({
    height,
    shapes,
    sheet = [SHEET, SHEET],
    width,
    ...props
}: DrawingProps) {
    return (
        <svg
            aria-hidden
            className={styles.drawing}
            height={height ?? width}
            // Larger drawings have a finer line
            strokeWidth={((1.35 + width * 0.012) * sheet[0]) / width}
            viewBox={`0 0 ${sheet.join(' ')}`}
            width={width}
            {...props}
        >
            <Takes>
                {(take) => {
                    const { line, wash } = draw(shapes, take);
                    return (
                        <>
                            <path className={styles.wash} d={wash} />
                            <path d={line} />
                        </>
                    );
                }}
            </Takes>
        </svg>
    );
});
