import type { ReactNode, Ref } from 'react';

import { redraw } from './redraw';
import { Takes } from './sketch';

interface LibraryIconProps {
    className?: string;
    ref?: Ref<SVGSVGElement>;
    size?: number | string;
}

// At this size, a line that strays no further than on a large drawing would look still
const SKETCH_STRENGTH = 1.7;

function glyph(drawing: ReactNode) {
    return function LibraryIcon({ className, ref, size = '1em' }: LibraryIconProps) {
        return (
            <svg
                aria-hidden
                className={className}
                height={size}
                ref={ref}
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                viewBox="0 0 24 24"
                width={size}
            >
                {drawing}
            </svg>
        );
    };
}

// Trembles while the link it is on is hovered. The first take is the shape as it is.
const sketch = (drawing: (draw: (path: string) => string) => ReactNode) =>
    glyph(
        <Takes>
            {(take) => drawing((path) => (take ? redraw(path, take, 24, SKETCH_STRENGTH) : path))}
        </Takes>,
    );

export const SectionArrowIcon = glyph(
    <path
        d="M3 13Q11 11.5 20.4 12.1M13.5 6Q16.2 9.6 21 12Q16.6 13.4 13.3 17.9"
        strokeWidth="1.55"
    />,
);

export const SectionRefreshIcon = glyph(
    <path d="M20.6 14C19.7 21.7 7 23.3 3.9 15C.1 5.1 14.9-.9 20.6 8.6M23.36 3.09Q21.63 5.07 20.6 8.6L15.06 5.39" />,
);

const sleeve = 'M2 6Q2 2 6 2L18 2.3Q22 2 22 6.3L21.8 18Q22 22 18 22L6 21.8Q2 22 2.2 18Z';

export const AlbumOfTheYearLogoIcon = glyph(
    <g stroke="var(--aoty-ink, #ffe2bb)" transform="rotate(-5 12 12)">
        <path d={sleeve} strokeWidth="1.25" />
        <g strokeWidth="1.65" transform="translate(1.7 1.5) scale(.86)">
            <path
                d="M0 7L2.2 0L4.1 7M.9 4.7L3.5 4.6"
                transform="translate(5.7 4) rotate(1) scale(1.04)"
            />
            <path
                d="M2.3.1C-.5.1-.6 7 2 7C4.7 7 4.8-.1 2.3.1"
                transform="translate(12.7 4) rotate(-4) scale(1.04)"
            />
            <path d="M-.2.3L4.4 0M2 .2L2.1 7" transform="translate(5.7 13) rotate(3) scale(1.04)" />
            <path
                d="M0 0L2.1 3.5L4.3.1M2.1 3.5L2 7"
                transform="translate(12.7 13) rotate(-1) scale(1.04)"
            />
        </g>
    </g>,
);

export const LastfmLogoIcon = glyph(
    <path
        d="M10 15C8 18 2 17 2 12C2 6 9 5 11 10L13.5 15Q15 18 19.3 16.6C24 15 21.5 12.8 18 12C12 10.6 16 4 21 8"
        stroke="#f46f5f"
        strokeWidth="2.5"
    />,
);

export const ListenBrainzLogoIcon = glyph(
    <g stroke="none">
        <path d="M11.15 1.2Q6 3.6 2.5 6.9L2.7 17.4L11.1 22.6Q10.7 11 11.15 1.2" fill="#7772bf" />
        <path d="M12.7 1.3L21.7 6.8Q22 12 21.3 17.5L12.6 22.6Z" fill="#ff9250" />
        <path
            d="M3 11l-.25 2M6.6 9l-.25 6M10.2 7l-.25 10M13.8 10l-.25 4M17.4 9l-.25 6M21 11l-.25 2"
            stroke="#281e1f"
            strokeWidth="1.7"
            transform="translate(4 3.9) scale(.67)"
        />
    </g>,
);

export const RateYourMusicLogoIcon = glyph(
    <g strokeWidth="2">
        <path d="M3 12C9 1 12 17 21 9" stroke="#8dbee6" />
        <path d="M3 15Q7 11 12 14T21 13" stroke="#549adb" />
        <path d="M5 18C11 14 12 22 19 17" stroke="#3664b1" strokeWidth="1.9" />
        <circle cx="14" cy="5" fill="#8dbee6" r="2.2" stroke="none" />
    </g>,
);

// The active link fills the same outlines. Keep the sleeve's note legible against the fill.
export const SidebarHomeIcon = sketch((draw) => (
    <path
        d={draw(
            'M3.7 10.4Q7.3 6 12.4 2.8L20.5 10.1L20.3 20.6Q18 21.2 14.4 21L14.5 14.2L10.1 14.4L10 21L4 20.9Z',
        )}
    />
));

export const SidebarArtistsIcon = sketch((draw) => (
    <g transform="rotate(6 12 12)">
        <path
            d={draw('M-3.9-.5C-3.6-5.6 3.8-5.3 3.8.2C3.9 5.8-4.3 4.9-3.9-.5Z')}
            strokeWidth="1.99"
            transform="translate(11 6.8) rotate(-6) scale(.93)"
        />
        <path d={draw('M3 20.4C4 11.2 18 10.2 21 20.2Q10 22 3 20.4Z')} />
    </g>
));

export const SidebarAlbumsIcon = sketch((draw) => (
    <>
        <g transform="rotate(-8 12 12)">
            <path d={draw(sleeve)} transform="translate(.4 2) scale(.86)" />
            <path
                d={draw('M11 7L11 15C10 20 3 17 7 14Q9 13 11 14M11 7L16 9')}
                fill="none"
                stroke="var(--sleeve-ink, currentColor)"
                strokeWidth="2"
            />
        </g>
        <path d={draw('M17 4Q24 8 21 16')} fill="none" strokeWidth="1.5" />
    </>
));

// A clef is a line, so it stays one where the others are filled
export const SidebarPiecesIcon = sketch((draw) => (
    <path
        d={draw(
            'M7.6 19.6C7 23 13.4 23.6 12.9 19.2L10.9 5.4C10.6 1.4 14 .6 14.5 3.4C15 6.6 12 8.6 9.6 10.8C5.6 14.4 7.4 18.8 12 18.6C17.4 18.3 17.4 11.8 12.9 11.6C9.4 11.5 9 15.2 11.4 15.9',
        )}
        fill="none"
        strokeWidth="1.85"
    />
));

export const SidebarCompilationsIcon = sketch((draw) => (
    <path
        d={draw('M2 5L6 4.6L6.2 20H2ZM9.5 4H13L13.3 19.7H9.4ZM15 6L18.4 5L22.5 19L19 20Z')}
        strokeWidth="1.6"
    />
));

const note = 'M-4.2-.2C-3.6-3.9 4.5-4.9 4.3-.8C4.2 3.7-4.8 4.8-4.2-.2Z';

export const SidebarTracksIcon = sketch((draw) => (
    <g strokeWidth="2.3125">
        <path d={draw(note)} transform="translate(5.4 18) scale(.8)" />
        <path d={draw(note)} transform="translate(16.5 16) scale(.8)" />
        <path d={draw('M8.8 17.5L9 6L20 3L20 15.7')} fill="none" strokeWidth="1.85" />
    </g>
));

export const SidebarGenresIcon = sketch((draw) => (
    <path
        d={draw('M2 3L10 2V12H2ZM14 2H22V8H14ZM2 16H10V22H2ZM14 12H22V22H14Z')}
        strokeWidth="1.7"
    />
));
