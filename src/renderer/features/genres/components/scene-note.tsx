import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './scene-note.module.css';

import { genreAlbumsQuery, genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { GenreLink } from '/@/renderer/features/genres/components/genre-link';
import { getGenrePath } from '/@/renderer/features/genres/utils/genre-tree';
import { findScene, pickArtists } from '/@/renderer/features/genres/utils/scene';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { typeset } from '/@/renderer/utils/typeset';
import { Album, RelatedArtist } from '/@/shared/types/domain-types';

const TEXT_COUNT = 6;
const MAX_ARTISTS = 3;

// Never the same text twice in a row
let lastText = Math.floor(Math.random() * TEXT_COUNT);
const nextText = () =>
    (lastText = (lastText + 1 + Math.floor(Math.random() * (TEXT_COUNT - 1))) % TEXT_COUNT);

interface SceneNoteProps {
    // What the scene is found by
    albums: Pick<Album, 'genres'>[];
    // Who the note is about
    artists: Pick<RelatedArtist, 'id'>[];
    className?: string;
    // An album is compared to one other artist, an artist to several
    kind: 'album' | 'artist';
    serverId: string;
}

// Who else in the library is part of the same scene, with other words and other names on every visit
export const SceneNote = ({ albums, artists, className, kind, serverId }: SceneNoteProps) => {
    const { i18n, t } = useTranslation();
    const [text] = useState(nextText);
    const [picks] = useState(() => Array.from({ length: MAX_ARTISTS }, Math.random));

    const { data: genres } = useQuery({ ...genresQueries.all(serverId), throwOnError: false });
    const counts = useMemo(
        () => new Map(genres?.items.map(({ albumCount, id }) => [id, albumCount ?? 0])),
        [genres?.items],
    );
    const scene = useMemo(() => findScene(albums, counts), [albums, counts]);
    const sceneQuery = useQuery({
        ...genreAlbumsQuery(serverId, scene ?? '', undefined, 0),
        enabled: !!scene,
        throwOnError: false,
    });
    const sceneAlbums = sceneQuery.data?.items;

    if (!scene || sceneQuery.isError) return null;
    // Holds its place
    if (!sceneAlbums) return <p className={clsx(styles.note, className)} />;

    const names = pickArtists(
        sceneAlbums,
        artists,
        picks.slice(0, kind === 'album' ? 1 : MAX_ARTISTS),
    );
    if (!names.length) return null;

    const path = getGenrePath(scene, counts);
    const list = new Intl.ListFormat(i18n.language).formatToParts(names.map(({ id }) => id));
    const nameOf = (id: string) => typeset(names.find((artist) => artist.id === id)!.name);

    return (
        <p className={clsx(styles.note, className)}>
            <Trans
                components={{
                    artist: (
                        <Link className={styles.marked} to={artistPath(names[0].id)}>
                            {typeset(names[0].name)}
                        </Link>
                    ),
                    artists: (
                        <span>
                            {list.map(({ type, value }, i) =>
                                type === 'element' ? (
                                    <Link key={value} to={artistPath(value)}>
                                        {nameOf(value)}
                                    </Link>
                                ) : (
                                    <span key={i}>{value}</span>
                                ),
                            )}
                        </span>
                    ),
                    scene:
                        kind === 'album' ? (
                            <GenreLink path={path} title={scene} />
                        ) : (
                            <GenreLink className={styles.marked} path={path}>
                                {/scene$/i.test(scene)
                                    ? scene
                                    : t('page.sceneNote.name', {
                                          scene: scene.replace(/^The /, ''),
                                      })}
                            </GenreLink>
                        ),
                }}
                i18nKey={`page.sceneNote.${kind}${text}`}
            />
        </p>
    );
};
