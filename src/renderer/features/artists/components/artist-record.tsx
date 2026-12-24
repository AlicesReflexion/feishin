import { memo, MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './artist-record.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { TrackUnderline } from '/@/renderer/features/albums/components/track-underline';
import {
    editionOf,
    isEp,
    labelsOf,
    recordYear,
} from '/@/renderer/features/artists/utils/discography';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { albumPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { formatDurationStringShort } from '/@/renderer/utils/format';
import { isAllCaps, typeset } from '/@/renderer/utils/typeset';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Album, LibraryItem } from '/@/shared/types/domain-types';

const openAlbumMenu = (album: Album) => (event: MouseEvent) => {
    event.preventDefault();
    ContextMenuController.call({ cmd: { items: [album], type: LibraryItem.ALBUM }, event });
};

interface ArtistRecordProps {
    album: Album;
    // Set only on the record that is playing, so the others skip re-renders
    currentSongId?: string;
    // On screen from the start, so the cover needn't wait to be seen
    eager: boolean;
}

export const ArtistRecord = memo(function ArtistRecord({
    album,
    currentSongId,
    eager,
}: ArtistRecordProps) {
    const { t } = useTranslation();
    const year = recordYear(album);
    const { name: edition, year: editionYear } = editionOf(album);
    const details = [
        [
            album.songCount && t('entity.trackWithCount', { count: album.songCount }),
            album.duration && formatDurationStringShort(album.duration),
        ],
        edition
            ? [typeset(edition), editionYear]
            : [editionYear && t('page.albumArtistDetail.editionYear', { year: editionYear })],
        labelsOf(album).map(typeset),
    ]
        .map((parts) => parts.filter(Boolean).join(', '))
        .filter(Boolean);

    return (
        <article
            className={styles.record}
            data-album-record
            data-current={!!currentSongId || undefined}
        >
            <Link
                aria-hidden
                className={styles.cover}
                onContextMenu={openAlbumMenu(album)}
                state={{ item: album }}
                tabIndex={-1}
                to={albumPath(album.id)}
            >
                <ItemImage
                    animatedImageId={album.animatedImageId}
                    enableViewport={!eager}
                    explicitStatus={album.explicitStatus}
                    id={album.imageId}
                    itemType={LibraryItem.ALBUM}
                    poseId={album.id}
                    serverId={album._serverId}
                    src={album.imageUrl}
                    thumbHash={album.thumbHash}
                    type="itemCard"
                />
            </Link>
            <div className={styles.notes}>
                <header className={styles.head}>
                    <h3 className={styles.title}>
                        <Link
                            data-caps={isAllCaps(album.name) || undefined}
                            onContextMenu={openAlbumMenu(album)}
                            state={{ item: album }}
                            to={albumPath(album.id)}
                        >
                            {typeset(album.name)}
                        </Link>
                        {/* Keyed like the album page, so both show the same line */}
                        {currentSongId && (
                            <TrackUnderline trackKey={`${album._serverId}:${currentSongId}`} />
                        )}
                    </h3>
                    <span className={styles.year}>
                        {[year, isEp(album) && t('releaseType.primary.ep')]
                            .filter(Boolean)
                            .join(', ')}
                    </span>
                </header>
                {details.map((detail, index) => (
                    <p className={styles.detail} key={index}>
                        {detail}
                    </p>
                ))}
            </div>
        </article>
    );
});

export const ArtistRecordSkeleton = () => (
    <div className={styles.record}>
        <Skeleton borderRadius="8px" containerClassName={styles.cover} />
        <Skeleton borderRadius="7px" height={26} width="40%" />
    </div>
);

// Live albums, demos and so on: found by name, without their tracks
export const ArtistRecordLine = memo(function ArtistRecordLine({ album }: { album: Album }) {
    return (
        <Link
            className={styles.line}
            onContextMenu={openAlbumMenu(album)}
            state={{ item: album }}
            to={albumPath(album.id)}
        >
            <span className={styles.lineCover}>
                <ItemImage
                    explicitStatus={album.explicitStatus}
                    id={album.imageId}
                    itemType={LibraryItem.ALBUM}
                    poseId={album.id}
                    serverId={album._serverId}
                    src={album.imageUrl}
                    thumbHash={album.thumbHash}
                    type="table"
                />
            </span>
            <span className={styles.lineTitle}>{typeset(album.name)}</span>
            <span className={styles.year}>{recordYear(album)}</span>
        </Link>
    );
});
