import type { ReactNode } from 'react';

import styles from './sketch.module.css';

const TAKES = [0, 1, 2];

// The same drawing three times, for a line that trembles. See the style sheet for what starts it.
export const Takes = ({ children }: { children: (take: number) => ReactNode }) => (
    <g className={styles.takes}>
        {TAKES.map((take) => (
            <g key={take}>{children(take)}</g>
        ))}
    </g>
);
