import { type CSSProperties, type Ref, useState } from 'react';

import styles from './detail-icons.module.css';

interface DetailIconProps {
    className?: string;
    ref?: Ref<SVGSVGElement>;
    size?: number | string;
}

export function DetailPlayIcon({ className, ref, size = 18 }: DetailIconProps) {
    return (
        <svg
            aria-hidden
            className={className}
            height={size}
            ref={ref}
            viewBox="0 0 24 24"
            width={size}
        >
            <path
                d="M4.3 6.7C4.4 3.1 6 2 9.5 3.3C13.6 4.9 18.5 8.2 20.1 10.4C21.4 12.3 20.1 13.9 18.1 15.4C15.2 17.6 10.6 20.4 7.5 21C3.7 21.8 4.2 17.4 4.1 14Z"
                fill="currentColor"
            />
        </svg>
    );
}

const ring =
    'M-2.95 0C-2.8-4 3.1-3.9 2.9 0C2.8 4-3.1 4-2.95 0ZM-.92 0C-1 1.4 1 1.25.96 0C.94-1.25-.98-1.1-.92 0Z';

export function DetailMoreIcon({ className, ref, size = 20 }: DetailIconProps) {
    return (
        <svg
            aria-hidden
            className={className}
            height={size}
            ref={ref}
            viewBox="0 0 24 24"
            width={size}
        >
            <g fill="currentColor" fillRule="evenodd">
                <path d={ring} transform="translate(3.8 12) rotate(-10) scale(.94)" />
                <path d={ring} transform="translate(12 12)" />
                <path d={ring} transform="translate(20.2 12) rotate(22) scale(.94)" />
            </g>
        </svg>
    );
}

// Each outline has its own resting tilt, bounce and angle for the three sparks.
const hearts = [
    {
        d: 'M13.9 20.8C11 20.1 2.2 15.8 2 9.8C1.9 5.1 6.8 3.5 10.8 9.1C11.3 1.2 19.8.8 20.9 7.3C21.8 12.9 16 20 13.9 20.8Z',
        lift: 1.3,
        ms: 450,
        star: 32,
        tilt: -8,
        turn: -11,
    },
    {
        d: 'M12.8 20.6C9.8 19.8 1.7 14.7 1.9 9C2.1 4.3 7.8 3.5 11.1 8.6C12.9 1.2 21.3 1.9 21.6 8.3C21.9 13.4 15.3 20 12.8 20.6Z',
        lift: 1.5,
        ms: 485,
        star: 35,
        tilt: 15,
        turn: -9,
    },
    {
        d: 'M14 21.3C10.6 19.9 3.1 14.7 2.7 9.5C2.3 4.5 7.6 3.2 10.7 8.7C11.1 1.6 18.8.1 20.2 6.3C21.6 12.7 15.7 20.4 14 21.3Z',
        lift: 1.7,
        ms: 425,
        star: 37,
        tilt: -10,
        turn: -12,
    },
    {
        d: 'M12.9 20C10.3 20 1.6 14.8 1.5 9.7C1.4 4.4 7.5 2.9 11.2 8.4C12.1 2.3 20.7 1.3 21.8 7.8C22.8 13.3 15.9 19.5 12.9 20Z',
        lift: 1.1,
        ms: 510,
        star: 36,
        tilt: 9,
        turn: -8,
    },
    {
        d: 'M14.4 20.6C10.7 20.1 2.6 16.3 2.2 10C1.9 5.1 7.8 4.3 10.8 9.6C10.8 1.5 19 .5 20.7 6.7C22.5 12 16.3 19.8 14.4 20.6Z',
        lift: 1.4,
        ms: 465,
        star: 39,
        tilt: -11,
        turn: -13,
    },
    {
        d: 'M13.1 21.1C11.2 20.1 2.6 14.8 2.4 8.5C2.3 3.9 8.3 2.6 11.6 8.9C12.8 1.4 20.3 1.6 21 7.4C21.9 14.2 14.5 20.7 13.1 21.1Z',
        lift: 1.9,
        ms: 440,
        star: 23,
        tilt: -14,
        turn: -9,
    },
    {
        d: 'M13.4 20.2C10.5 19.6 1.5 15.1 1.8 9.8C2.1 5.1 6.7 3.9 10.5 8.7C11.7 2.1 20.8 1.1 21.5 7.6C22.1 13.4 15.7 19.5 13.4 20.2Z',
        lift: 1.25,
        ms: 495,
        star: 34,
        tilt: -9,
        turn: -10,
    },
    {
        d: 'M13.8 21C10.4 19.7 3 15.4 2.8 9.7C2.6 5 7.9 3.9 11.3 9.5C12 2 19.1 1.5 20.5 7C22 12.8 15.8 20.3 13.8 21Z',
        lift: 1.55,
        ms: 410,
        star: 34,
        tilt: 7,
        turn: -12,
    },
    {
        d: 'M12.4 21.2C9.8 19.9 1.6 14.2 2.2 8.2C2.7 3.4 8.2 2.7 11.7 8.5C13.5 1.4 21.4 2.1 21.4 8.6C21.3 14.7 14.7 20.3 12.4 21.2Z',
        lift: 1.65,
        ms: 475,
        star: 41,
        tilt: 13,
        turn: -8,
    },
    {
        d: 'M14.2 20.1C10.6 19.9 1.8 15.6 1.9 9.4C2 4.5 7 3.9 10.5 8.9C11.7 1.7 19.9 1.9 21.2 7.2C22.7 13.3 16.2 19.7 14.2 20.1Z',
        lift: 1.15,
        ms: 500,
        star: 40,
        tilt: -12,
        turn: -11,
    },
    {
        d: 'M13.2 20.9C10.6 20.1 2.6 15.4 2.3 9.3C2 4 8 2.4 11.7 8C12.9 1.6 20.6 1.8 20.9 8.1C21.2 13.9 15.3 20.4 13.2 20.9Z',
        lift: 1.75,
        ms: 430,
        star: 39,
        tilt: 17,
        turn: -10,
    },
    {
        d: 'M14 21C11 20.4 1.9 15.1 1.7 9.2C1.5 4.7 7.1 3.4 10.9 9.3C11.7 1.1 20.6 1 21.4 7.8C22.2 14.6 15.8 20.6 14 21Z',
        lift: 1.45,
        ms: 460,
        star: 36,
        tilt: -9,
        turn: -12,
    },
];

interface HeartStickerProps {
    className?: string;
    seed: number;
    style?: CSSProperties;
}

// The same number always gives the same one
export const HeartSticker = ({ className, seed, style }: HeartStickerProps) => {
    const { d, tilt } = hearts[seed % hearts.length];
    return (
        <svg aria-hidden className={className} style={style} viewBox="0 0 24 24">
            <path
                d={d}
                fill="currentColor"
                stroke="currentColor"
                strokeLinejoin="round"
                strokeWidth="2.5"
                transform={`rotate(${tilt} 12 12)`}
            />
        </svg>
    );
};

export function DetailFavoriteIcon({ className, ref, size = 20 }: DetailIconProps) {
    // Both detail pages key their content by item ID. Keep the drawing across query updates.
    const [heart] = useState(() => hearts[Math.floor(Math.random() * hearts.length)]);
    const style = {
        '--wink-duration': `${heart.ms}ms`,
        '--wink-lift': `-${heart.lift}px`,
        '--wink-turn': `${heart.turn}deg`,
        overflow: 'visible',
    } as CSSProperties;

    return (
        <svg
            aria-hidden
            className={className}
            height={size}
            ref={ref}
            style={style}
            viewBox="0 0 24 24"
            width={size}
        >
            <g transform={`rotate(${heart.tilt} 12 12)`}>
                <path
                    className={styles.heart}
                    d={heart.d}
                    stroke="currentColor"
                    strokeLinejoin="round"
                    strokeWidth="2.5"
                />
            </g>
            <g transform={`translate(12 12) rotate(${heart.star})`}>
                <g className={styles.star}>
                    <path
                        d="M0-2.6Q.4-.5 2.2 0Q.5.35 0 2.6Q-.4.4-2.2 0Q-.3-.55 0-2.6"
                        transform="rotate(-20)"
                    />
                </g>
                <g stroke="currentColor" strokeLinecap="round" strokeWidth="1.65">
                    <g transform="rotate(26)">
                        <path className={styles.ray} d="M0 1.45Q.15 0-.08-1.45" />
                    </g>
                    <g transform="rotate(48)">
                        <path className={styles.ray} d="M0 1.05Q.15 0-.08-1.05" />
                    </g>
                </g>
            </g>
        </svg>
    );
}
