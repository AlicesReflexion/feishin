import { memo } from 'react';

import styles from './genre-icon.module.css';

import { findIcon } from '/@/renderer/features/genres/utils/genre-look';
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

interface Drawing {
    line: string;
    wash: string;
}

const drawings = new Map<string[], Drawing[]>();

const draw = (shapes: string[], take: number): Drawing => {
    const takes = drawings.get(shapes) ?? [];
    drawings.set(shapes, takes);
    takes[take] ??= shapes.reduce<Drawing>(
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

interface GenreIconProps {
    // The genre and those above it, the main one first
    path: string[];
    size: number;
}

// Paths are made anew whenever something around an icon renders
const isSame = (a: GenreIconProps, b: GenreIconProps) =>
    a.size === b.size && a.path.at(-1) === b.path.at(-1) && findIcon(a.path) === findIcon(b.path);

// Trembles while something around it sets `--redraw`
export const GenreIcon = memo(function GenreIcon({ path, size }: GenreIconProps) {
    const shapes = findIcon(path);
    return (
        <svg
            aria-hidden
            className={styles.icon}
            data-genre-icon={path.at(-1)}
            height={size}
            // Larger drawings have a finer line
            strokeWidth={((1.35 + size * 0.012) * SHEET) / size}
            viewBox={`0 0 ${SHEET} ${SHEET}`}
            width={size}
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
}, isSame);
