import styles from './brace.module.css';

// The ends keep their size, and only what is between them stretches
const TOPS = [
    'M13 2.6C10.5 2.4 7.4 3 6 5.2C4.5 7.6 4.2 11 4.2 16',
    'M13.6 3.4C10 2.2 6.8 3.6 5.6 6C4.5 8.4 4.4 12 4.2 16',
    'M12.4 2.2C9.6 2.8 7 3.8 5.8 6.4C4.8 8.6 4 12 4.2 16',
];
const MIDDLES = [
    'M4.2 0C4.9 30 3.4 62 4 100',
    'M4.2 0C3.5 24 4.9 70 4 100',
    'M4.2 0C5 20 3.2 48 4 100',
];
const ENDS = [
    'M4 0C4 5 4.2 8.6 6 11C7.6 13 10.4 13.6 13.2 13.2',
    'M4 0C3.7 4.8 4.6 9 6.4 11.2C8.2 13.2 10.8 13 12.6 12.8',
    'M4 0C4.2 4.4 4 7.8 5.6 10.6C7.2 13.2 10 13.8 13.6 13.4',
];

// A bracket drawn down the side of what belongs together
export const Brace = ({ seed = 0 }: { seed?: number }) => (
    <span aria-hidden className={styles.brace}>
        <svg height="16" viewBox="0 0 16 16" width="16">
            <path d={TOPS[seed % 3]} />
        </svg>
        <svg className={styles.middle} preserveAspectRatio="none" viewBox="0 0 16 100" width="16">
            <path d={MIDDLES[(seed + 1) % 3]} />
        </svg>
        <svg className={styles.end} height="16" viewBox="0 0 16 16" width="16">
            <path d={ENDS[(seed * 2) % 3]} />
        </svg>
    </span>
);
