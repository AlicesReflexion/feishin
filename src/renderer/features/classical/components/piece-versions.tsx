import clsx from 'clsx';
import formatDuration from 'format-duration';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './piece-versions.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { TrackUnderline } from '/@/renderer/features/albums/components/track-underline';
import { PieceVersion } from '/@/renderer/features/classical/utils/piece-recordings';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { albumPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { usePlayerSong } from '/@/renderer/store';
import { typeset } from '/@/renderer/utils/typeset';
import { Icon } from '/@/shared/components/icon/icon';
import { LibraryItem } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

const MAX_OTHERS = 4;

type Sort = 'length' | 'year';

const SORTS: Record<Sort, (a: PieceVersion, b: PieceVersion) => number> = {
    length: (a, b) => a.duration - b.duration,
    year: (a, b) => (a.year ?? Infinity) - (b.year ?? Infinity),
};

const Version = ({ version }: { version: PieceVersion }) => {
    const { t } = useTranslation();
    const { addToQueueByData, mediaTogglePlayPause } = usePlayer();
    const setFavorite = useSetFavorite();
    const currentSong = usePlayerSong();
    const { album, arrangement, duration, main, movement, others, songs, year } = version;
    const current = songs.find(
        ({ _serverId, id }) => id === currentSong?.id && _serverId === currentSong._serverId,
    );
    const isLiked = songs.every(({ userFavorite }) => userFavorite);
    const title = typeset(main);
    const notes = [
        movement && typeset(movement),
        arrangement !== null &&
            (arrangement ? typeset(arrangement) : t('page.classical.arrangement')),
        typeset(others.slice(0, MAX_OTHERS).join(', ')),
        others.length > MAX_OTHERS &&
            t('page.classical.andMore', { count: others.length - MAX_OTHERS }),
    ].filter(Boolean);

    return (
        <li
            className={styles.version}
            data-current={!!current || undefined}
            onContextMenu={(event) => {
                event.preventDefault();
                ContextMenuController.call({
                    cmd: { items: songs, type: LibraryItem.SONG },
                    event,
                });
            }}
        >
            <button
                aria-current={!!current || undefined}
                aria-label={t('page.classical.playVersion', { album: album.name, name: title })}
                className={styles.play}
                onClick={() =>
                    current ? mediaTogglePlayPause() : addToQueueByData(songs, Play.NOW)
                }
                type="button"
            />
            <span className={styles.sleeve}>
                <ItemImage
                    explicitStatus={album.explicitStatus}
                    id={album.imageId}
                    itemType={LibraryItem.ALBUM}
                    poseId={album.id}
                    serverId={album._serverId}
                    src={album.imageUrl}
                    thumbHash={album.thumbHash}
                    type="itemCard"
                />
            </span>
            <span className={styles.text}>
                <span className={styles.line}>
                    <span className={styles.name}>
                        {title}
                        {current && (
                            <TrackUnderline trackKey={`${current._serverId}:${current.id}`} />
                        )}
                    </span>
                    {year && <span className={styles.year}>{year}</span>}
                </span>
                {notes.length > 0 && <span className={styles.notes}>{notes.join(', ')}</span>}
                <Link className={styles.album} state={{ item: album }} to={albumPath(album.id)}>
                    {typeset(album.name)}
                </Link>
            </span>
            <time className={styles.duration}>{formatDuration(duration)}</time>
            <button
                aria-label={t(isLiked ? 'action.removeFromFavorites' : 'action.addToFavorites')}
                aria-pressed={isLiked}
                className={clsx(styles.like, { [styles.liked]: isLiked })}
                onClick={() =>
                    setFavorite(
                        songs[0]._serverId,
                        songs.map(({ id }) => id),
                        LibraryItem.SONG,
                        !isLiked,
                    )
                }
                type="button"
            >
                <Icon fill={isLiked ? 'primary' : undefined} icon="favorite" size={19} />
            </button>
        </li>
    );
};

// Everyone in the library who plays the piece
export const PieceVersions = ({ versions }: { versions: PieceVersion[] }) => {
    const { t } = useTranslation();
    const { addToQueueByData } = usePlayer();
    const [sort, setSort] = useState<Sort>('year');
    const sorted = useMemo(() => [...versions].sort(SORTS[sort]), [sort, versions]);

    return (
        <>
            <div className={styles.head}>
                <button
                    className={walnut.primaryButton}
                    onClick={() =>
                        addToQueueByData(
                            sorted.flatMap(({ songs }) => songs),
                            Play.NOW,
                        )
                    }
                    type="button"
                >
                    <Icon icon="detailPlay" size={18} />
                    {versions.length > 1
                        ? t('page.classical.playAll', { count: versions.length })
                        : t('player.play')}
                </button>
                {versions.length > 1 && (
                    <div className={styles.sorts}>
                        {(['year', 'length'] as const).map((key) => (
                            <button
                                aria-pressed={sort === key}
                                key={key}
                                onClick={() => setSort(key)}
                                type="button"
                            >
                                {t(`page.classical.sort.${key}`)}
                            </button>
                        ))}
                    </div>
                )}
            </div>
            <ul className={styles.versions}>
                {sorted.map((version) => (
                    <Version key={version.id} version={version} />
                ))}
            </ul>
        </>
    );
};
