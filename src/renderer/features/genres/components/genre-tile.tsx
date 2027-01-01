import type { Album, Genre } from '/@/shared/types/domain-types';

import { CSSProperties, memo } from 'react';
import { useTranslation } from 'react-i18next';

import { GenreIcon } from './genre-icon';
import { GenreLink } from './genre-link';
import styles from './genre-tile.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { getTone, hashName } from '/@/renderer/features/genres/utils/genre-look';
import { LibraryItem } from '/@/shared/types/domain-types';

// Piles laid by hand: x, y and size of each sleeve on a tile 307 pixels wide. The others lie around the
// first one.
const PILES = [
    [
        [150, 28, 108],
        [257, 58, 88],
        [250, -14, 73],
        [146, -43, 72],
        [190, 135, 70],
        [124, 135, 68],
        [90, -12, 58],
        [88, 44, 63],
    ],
    [
        [184, -16, 116],
        [256, 99, 94],
        [186, 99, 71],
        [114, 2, 71],
        [128, 72, 57],
        [299, 30, 70],
        [134, 128, 53],
        [74, 72, 55],
    ],
    [
        [200, 60, 114],
        [132, 82, 69],
        [196, -24, 85],
        [280, -10, 71],
        [114, 0, 83],
        [146, 150, 56],
        [76, 82, 57],
        [313, 60, 60],
    ],
];
const WIDTH = 307;
// How far apart they go on hover
const SPREAD = 0.07;

const center = ([x, y, size]: number[]) => [x + size / 2, y + size / 2];

interface GenreTileProps {
    genre: Genre;
    pile?: Album[];
}

export const GenreTile = memo(function GenreTile({ genre, pile = [] }: GenreTileProps) {
    const { t } = useTranslation();
    const { albumCount, name, songCount } = genre;
    const path = [name];
    const places = PILES[hashName(name) % PILES.length];
    const [middleX, middleY] = center(places[0]);

    return (
        <GenreLink
            className={styles.tile}
            data-genre-tile={name}
            genre={genre}
            path={path}
            style={{ '--tone': getTone(path) } as CSSProperties}
        >
            {pile.slice(0, places.length).map((album, i) => {
                const [x, y, size] = places[i];
                const [ownX, ownY] = center(places[i]);
                return (
                    <span
                        className={styles.sleeve}
                        data-genre-sleeve={album.id}
                        key={album.id}
                        style={
                            {
                                '--spread-x': `${((ownX - middleX) * SPREAD).toFixed(1)}px`,
                                '--spread-y': `${((ownY - middleY) * SPREAD).toFixed(1)}px`,
                                height: size,
                                // The pile stays at the right, however wide the tile is
                                left: `calc(100% - ${WIDTH - x}px)`,
                                top: y,
                                width: size,
                            } as CSSProperties
                        }
                    >
                        <ItemImage
                            explicitStatus={album.explicitStatus}
                            framed
                            id={album.imageId}
                            includeLoader={false}
                            includeUnloader={false}
                            itemType={LibraryItem.ALBUM}
                            serverId={album._serverId}
                            src={album.imageUrl}
                            type="itemCard"
                        />
                    </span>
                );
            })}
            <span className={styles.shade} />
            <span className={styles.icon}>
                <GenreIcon path={path} size={62} />
            </span>
            <strong className={styles.name}>{name}</strong>
            <small className={styles.count}>
                {albumCount == null
                    ? songCount != null && t('entity.trackWithCount', { count: songCount })
                    : t('entity.albumWithCount', { count: albumCount })}
            </small>
        </GenreLink>
    );
});
