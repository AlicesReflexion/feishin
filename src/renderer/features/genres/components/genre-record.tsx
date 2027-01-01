import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { GenreLink } from './genre-link';
import styles from './genre-record.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { getOtherGenres } from '/@/renderer/features/genres/utils/genre-record';
import { GenreCounts } from '/@/renderer/features/genres/utils/genre-tree';
import { albumPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { typeset } from '/@/renderer/utils/typeset';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Album, LibraryItem } from '/@/shared/types/domain-types';

interface GenreRecordProps {
    album: Album;
    counts: GenreCounts;
    // The one whose page it is on
    genre: string;
    loadAhead?: boolean;
}

export const GenreRecord = memo(function GenreRecord({
    album,
    counts,
    genre,
    loadAhead,
}: GenreRecordProps) {
    const { t } = useTranslation();
    const others = useMemo(() => getOtherGenres(album, genre, counts), [album, counts, genre]);
    const link = { state: { item: album }, to: albumPath(album.id) };
    return (
        <div
            className={styles.record}
            data-album-record
            onContextMenu={(event) => {
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: [album], type: LibraryItem.ALBUM },
                    event,
                });
            }}
        >
            {/* The title is the same link, and the one for the keyboard */}
            <Link
                {...link}
                aria-hidden
                className={walnut.cover}
                data-genre-sleeve={album.id}
                tabIndex={-1}
            >
                <ItemImage
                    animatedImageId={album.animatedImageId}
                    explicitStatus={album.explicitStatus}
                    id={album.imageId}
                    itemType={LibraryItem.ALBUM}
                    loadAhead={loadAhead}
                    poseId={album.id}
                    serverId={album._serverId}
                    src={album.imageUrl}
                    thumbHash={album.thumbHash}
                    type="itemCard"
                />
            </Link>
            <div className={styles.text}>
                <Link {...link} className={styles.title}>
                    {typeset(album.name)}
                    {album.releaseYear && <span className={styles.year}> {album.releaseYear}</span>}
                </Link>
                <span className={styles.artist}>{album.albumArtistName}</span>
                {others.length > 0 && (
                    <span className={styles.others}>
                        {others.map((path) => (
                            <GenreLink className={styles.other} key={path.at(-1)} path={path}>
                                {t('page.genreDetail.also', { genre: path.at(-1) })}
                            </GenreLink>
                        ))}
                    </span>
                )}
            </div>
        </div>
    );
});

export const GenreRecordSkeleton = () => (
    <div className={styles.record}>
        <Skeleton borderRadius="8px" containerClassName={walnut.cover} />
    </div>
);
