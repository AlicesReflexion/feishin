import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './genre-band.module.css';
import { GenreIcon } from './genre-icon';
import { GenreLink } from './genre-link';

import { getTone } from '/@/renderer/features/genres/utils/genre-look';
import { Genre } from '/@/shared/types/domain-types';

interface GenreBandProps {
    genre?: Genre;
    // Of the page that is open, which leads back to the genre above it
    isLast: boolean;
    path: string[];
}

export const GenreBand = ({ genre, isLast, path }: GenreBandProps) => {
    const { t } = useTranslation();
    const name = path.at(-1)!;
    return (
        <GenreLink
            aria-label={isLast ? t('page.genreDetail.close', { genre: name }) : name}
            className={styles.band}
            data-genre-band={name}
            genre={genre}
            path={isLast ? path.slice(0, -1) : path}
            style={
                { '--tone': getTone(path, path.length - 1), zIndex: -path.length } as CSSProperties
            }
        >
            <GenreIcon path={path} size={44} />
            <strong className={styles.name}>{name}</strong>
            <small className={styles.count}>{genre?.albumCount?.toLocaleString()}</small>
        </GenreLink>
    );
};
