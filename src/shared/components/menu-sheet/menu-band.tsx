import type { CSSProperties, ReactNode } from 'react';

import sheet from './menu-sheet.module.css';

export interface MenuBand {
    /** The cover's color. Without one the band takes a tint of the theme. */
    color?: string;
    /** Handwritten after the title of a slim band */
    note?: ReactNode;
    subtitle?: ReactNode;
    title: string;
    /** Full carries the title sideways, for tall menus. Slim is only color, with the title on top. */
    variant?: 'full' | 'slim';
}

/** Props for the sheet that has the band as a direct child */
export const menuBandProps = (band?: MenuBand) =>
    band && {
        'data-band': band.variant ?? 'full',
        'data-cover': band.color ? '' : undefined,
        style: { '--menu-cover': band.color } as CSSProperties,
    };

export const MenuBand = ({ note, subtitle, title }: MenuBand) => (
    <div className={sheet.band}>
        <div className={sheet.bandTitle} title={title}>
            {title}
            {!!note && <span className={sheet.note}>{note}</span>}
        </div>
        {subtitle && <div className={sheet.bandSubtitle}>{subtitle}</div>}
    </div>
);
