import type { HTMLAttributes } from 'react';

import clsx from 'clsx';

import styles from './album-art.module.css';

import { LibraryItem } from '/@/shared/types/domain-types';

export const hasAlbumArt = (type?: LibraryItem) =>
    type === LibraryItem.ALBUM ||
    type === LibraryItem.SONG ||
    type === LibraryItem.QUEUE_SONG ||
    type === LibraryItem.PLAYLIST_SONG;

// Derive the three offsets from the cover key so virtualized tiles keep their
// positions across remounts. Mix the bytes even for sequential numeric IDs.
export function albumArtProps(
    key?: null | string,
    props: Pick<HTMLAttributes<HTMLElement>, 'className' | 'style'> = {},
) {
    if (!key) return props;

    let hash = 2166136261;
    for (let i = 0; i < Math.min(key.length, 256); i++) {
        hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
    }
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    const offset = (shift: number) => ((((hash >>> shift) & 255) / 255) * 4 - 2).toFixed(2);

    return {
        ...props,
        className: clsx(props.className, styles.artwork),
        style: {
            ...props.style,
            ['--album-pose' as string]: `translate(${offset(0)}px, ${offset(8)}px) rotate(${offset(16)}deg)`,
        },
    };
}
