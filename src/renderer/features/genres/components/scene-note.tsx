import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './scene-note.module.css';

import { genreAlbumsQuery, genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { GenreLink } from '/@/renderer/features/genres/components/genre-link';
import { getGenrePath } from '/@/renderer/features/genres/utils/genre-tree';
import { findScene, getSceneName, pickArtists } from '/@/renderer/features/genres/utils/scene';
import { WrittenText } from '/@/renderer/features/shared/components/handwriting/written-text';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { typeset } from '/@/renderer/utils/typeset';
import { Album, RelatedArtist } from '/@/shared/types/domain-types';

const TEXT_COUNT = 6;
const MAX_ARTISTS = 3;

type Kind = 'album' | 'artist';

// Never the same text twice in a row
const lastTexts: Partial<Record<Kind, number>> = {};
const nextText = (kind: Kind) => {
    const last = lastTexts[kind];
    const text =
        last === undefined
            ? Math.floor(Math.random() * TEXT_COUNT)
            : (last + 1 + Math.floor(Math.random() * (TEXT_COUNT - 1))) % TEXT_COUNT;
    lastTexts[kind] = text;
    return text;
};

interface SceneNoteProps {
    // What the scene is found by
    albums: Pick<Album, 'genres'>[];
    // Who the note is about
    artists: Pick<RelatedArtist, 'id'>[];
    className?: string;
    // An album is compared to one other artist, an artist to several
    kind: Kind;
    serverId: string;
}

// Who else in the library is part of the same scene, with other words and other names on every visit
export const SceneNote = ({ albums, artists, className, kind, serverId }: SceneNoteProps) => {
    const [picks] = useState(() => Array.from({ length: MAX_ARTISTS }, Math.random));

    const genresQuery = useQuery({
        ...genresQueries.all(serverId),
        retry: 2,
        throwOnError: false,
    });
    const genres = genresQuery.data?.items;
    const counts = useMemo(
        () => genres && new Map(genres.map(({ albumCount, id }) => [id, albumCount ?? 0])),
        [genres],
    );
    const scene = useMemo(() => findScene(albums, counts), [albums, counts]);
    const sceneQuery = useQuery({
        ...genreAlbumsQuery(serverId, scene ?? '', undefined, 0),
        // Only once. Every song that is played makes the list outdated, which doesn't matter here.
        enabled: ({ state }) => !!counts && !!scene && !state.data,
        retry: 2,
        throwOnError: false,
    });
    const sceneAlbums = sceneQuery.data?.items;

    if (!scene || genresQuery.isError || sceneQuery.isError) return null;
    // Holds its place from the first frame on, as covers may already fly to what is below it
    if (!counts || !sceneAlbums) return <p className={clsx(styles.note, className)} />;

    const names = pickArtists(
        sceneAlbums,
        artists,
        picks.slice(0, kind === 'album' ? 1 : MAX_ARTISTS),
    );
    if (!names.length) return null;

    return (
        <WrittenText className={clsx(styles.note, className)}>
            <SceneText kind={kind} names={names} path={getGenrePath(scene, counts)} />
        </WrittenText>
    );
};

interface SceneTextProps {
    kind: Kind;
    names: Pick<RelatedArtist, 'id' | 'name'>[];
    path: string[];
}

// On its own, so that only texts that can be read count as the last one
const SceneText = ({ kind, names, path }: SceneTextProps) => {
    const { i18n, t } = useTranslation();
    const [text] = useState(() => nextText(kind));
    const scene = path.at(-1)!;
    const list = new Intl.ListFormat(i18n.language).formatToParts(names.map(({ id }) => id));
    const nameOf = (id: string) => typeset(names.find((artist) => artist.id === id)!.name);

    return (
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
                            {t('page.sceneNote.name', { scene: getSceneName(scene) })}
                        </GenreLink>
                    ),
            }}
            i18nKey={`page.sceneNote.${kind}${text}`}
        />
    );
};
