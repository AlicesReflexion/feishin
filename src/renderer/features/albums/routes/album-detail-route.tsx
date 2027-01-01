import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { TFunction } from 'i18next';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import styles from './album-detail-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { albumQueries } from '/@/renderer/features/albums/api/album-api';
import { AlbumFiles } from '/@/renderer/features/albums/components/album-files';
import { AlbumTrackRow } from '/@/renderer/features/albums/components/album-track-row';
import { DiscTitle } from '/@/renderer/features/albums/components/disc-title';
import { JoinedArtists } from '/@/renderer/features/albums/components/joined-artists';
import { useAlbumDetailQuery } from '/@/renderer/features/albums/hooks/use-album-detail-query';
import { useTrackRows } from '/@/renderer/features/albums/hooks/use-track-rows';
import { sortTracks } from '/@/renderer/features/albums/utils/sort-tracks';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { prefetchArtist } from '/@/renderer/features/artists/api/prefetch-artist';
import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import { AlbumProgramme } from '/@/renderer/features/classical/components/album-programme';
import { ProgrammeCast } from '/@/renderer/features/classical/components/programme-cast';
import { getProgramme } from '/@/renderer/features/classical/utils/programme';
import { SceneNote } from '/@/renderer/features/genres/components/scene-note';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { DetailActions } from '/@/renderer/features/shared/components/walnut/detail-actions';
import { DetailBackButton } from '/@/renderer/features/shared/components/walnut/detail-back-button';
import { plainBiography } from '/@/renderer/features/shared/components/walnut/walnut-biography';
import {
    albumPath,
    artistPath,
    WalnutAlbumTile,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import { WalnutExternalLinks } from '/@/renderer/features/shared/components/walnut/walnut-external-links';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { landingRef, moreRef } from '/@/renderer/features/shared/cover-flight/cover-flight';
import {
    DETAIL_COVER_WIDTH,
    useDetailCoverSize,
} from '/@/renderer/features/shared/hooks/use-detail-cover-size';
import { useSavedScroll } from '/@/renderer/features/shared/hooks/use-saved-scroll';
import { isVariousArtists } from '/@/renderer/features/shared/utils';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { formatDurationStringShort } from '/@/renderer/utils';
import { typeset } from '/@/renderer/utils/typeset';
import { Icon } from '/@/shared/components/icon/icon';
import { albumArtProps } from '/@/shared/components/image/album-art';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Album, LibraryItem, RelatedArtist, Song } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

const MORE_FROM_ARTIST_COUNT = 4;

const releaseKey = (album: Album) => album.releaseDate || String(album.releaseYear ?? '');

const ARTIST_LINK_PROPS = { linkProps: { inherit: true }, rootTextProps: { inherit: true } };

interface TrackListProps {
    albumArtistName?: string;
    albumArtists?: Pick<RelatedArtist, 'id' | 'name'>[];
    songs: Song[];
}

const TrackList = ({ albumArtistName, albumArtists, songs: ordered }: TrackListProps) => {
    const getRow = useTrackRows(ordered);

    // Only multi-disc albums get disc headers
    const discs = useMemo(() => {
        const byDisc = new Map<number, Song[]>();
        ordered.forEach((song) => {
            const list = byDisc.get(song.discNumber);
            if (list) list.push(song);
            else byDisc.set(song.discNumber, [song]);
        });
        return [...byDisc.values()];
    }, [ordered]);

    const rows = (discSongs: Song[]) =>
        discSongs.map((song) => (
            <AlbumTrackRow
                albumArtistName={albumArtistName}
                albumArtists={albumArtists}
                key={song.id}
                {...getRow(song)}
            />
        ));

    if (discs.length < 2) return rows(ordered);

    return discs.map((discSongs) => (
        <section key={discSongs[0].discNumber}>
            <DiscTitle song={discSongs[0]} />
            {rows(discSongs)}
        </section>
    ));
};

// "recorded 1967" and "and 1974", each on a line
const getRecorded = (t: TFunction, years: number[]) => [
    t('page.classical.recorded', { year: years[0] }),
    years.length === 2 && t('page.classical.andYear', { year: years[1] }),
    years.length > 2 && t('page.classical.toYear', { year: years.at(-1) }),
];

interface MoreFromArtistProps {
    albumId: string;
    artist: Pick<RelatedArtist, 'id' | 'name'>;
    serverId: string;
}

const MoreFromArtist = ({ albumId, artist, serverId }: MoreFromArtistProps) => {
    const { t } = useTranslation();
    const albumsQuery = useQuery(artistsQueries.albumArtistAlbums({ id: artist.id, serverId }));
    const albumItems = albumsQuery.data?.items;

    // The rest of the same answer, so that the cover can fly to the page of the artist at once
    useEffect(() => {
        if (!isVariousArtists(artist.name)) void prefetchArtist(artist.id);
    }, [artist.id, artist.name]);

    const moreAlbums = useMemo(() => {
        if (!albumItems?.length) return [];
        return albumItems
            .filter(
                (item) =>
                    item.id !== albumId &&
                    (item.albumArtists.length === 0 ||
                        item.albumArtists.some((a) => a.id === artist.id)),
            )
            .sort((a, b) => releaseKey(b).localeCompare(releaseKey(a)))
            .slice(0, MORE_FROM_ARTIST_COUNT);
    }, [albumId, albumItems, artist.id]);

    if (!moreAlbums.length) return null;

    return (
        <section className={styles.moreFrom}>
            <svg aria-hidden className={styles.rule} preserveAspectRatio="none" viewBox="0 0 100 5">
                <path d="M0 2.4Q24 1.7 51 2.8T100 2.1" />
            </svg>
            <h2 className={clsx(walnut.serifHeading, styles.moreHead)}>
                <Link className={styles.moreLink} to={artistPath(artist.id)}>
                    {artist.name
                        ? t('page.albumDetail.moreFromGeneric', { item: typeset(artist.name) })
                        : t('page.albumDetail.moreFromArtist')}
                    <Icon className={styles.moreChevron} icon="sectionArrow" size={22} />
                </Link>
            </h2>
            <div className={styles.moreGrid} data-more-from ref={moreRef}>
                {moreAlbums.map((item) => (
                    <WalnutAlbumTile album={item} animate key={item.id} showYear />
                ))}
            </div>
        </section>
    );
};

const AlbumDetailRoute = () => {
    const { t } = useTranslation();
    const { albumId } = useParams() as { albumId: string };
    const previewTarget = useRef<HTMLDivElement>(null);
    const notesRef = useSavedScroll('notes');
    const tracksRef = useSavedScroll('tracks');
    const coverSize = useDetailCoverSize(DETAIL_COVER_WIDTH);
    const serverId = useCurrentServerId();
    const { addToQueueByData, addToQueueByFetch } = usePlayer();

    // Not suspense: the clicked list item is placeholder data so the hero shows immediately
    const detailQuery = useAlbumDetailQuery(albumId, serverId);
    const album = detailQuery.data;
    // Shared by Play and the track list so both queue the same order
    const albumSongs = album?.songs;
    const songs = useMemo(() => albumSongs && sortTracks(albumSongs), [albumSongs]);
    // The album itself also has the genres of Last.fm
    const tagged = useMemo(
        () => albumSongs && [{ genres: albumSongs.flatMap(({ genres }) => genres) }],
        [albumSongs],
    );
    const programmeQuery = useQuery(classicalQueries.programme(serverId, albumId));
    // The list of an album without classical music doesn't wait for a second try
    const isProgrammeKnown = !programmeQuery.isPending || programmeQuery.failureCount > 0;
    const programme = useMemo(
        () => (programmeQuery.data && songs ? getProgramme(programmeQuery.data, songs) : null),
        [programmeQuery.data, songs],
    );
    // A cast takes the place of the artist, and other facts that of these, once the songs are there
    const isComing = !!programmeQuery.data && !songs;
    // Last.fm wiki via getAlbumInfo2
    const infoQuery = useQuery({
        ...albumQueries.info({ query: { id: albumId }, serverId }),
        // Behind the tracks, as the server may have to ask others for the notes
        enabled: !!album && !detailQuery.isPlaceholderData,
    });
    const notes = infoQuery.data?.notes;
    const description = useMemo(() => typeset(plainBiography(notes)), [notes]);

    if (!album) {
        if (detailQuery.isError) throw detailQuery.error;
        return <Spinner container />;
    }

    const isInPieces =
        programme &&
        programme.pieceCount > 1 &&
        programme.blocks.every(({ type }) => type !== 'songs');
    const facts = [
        ...(programme?.recorded.length
            ? getRecorded(t, programme.recorded)
            : [album.releaseYear || null]),
        isInPieces
            ? t('page.classical.pieceWithCount', { count: programme.pieceCount })
            : album.songCount != null && t('entity.trackWithCount', { count: album.songCount }),
        album.duration ? formatDurationStringShort(album.duration) : null,
    ].filter(Boolean);

    const playAlbum = () => {
        if (songs?.length) {
            addToQueueByData(songs, Play.NOW);
        } else {
            addToQueueByFetch(album._serverId, [album.id], LibraryItem.ALBUM, Play.NOW);
        }
    };

    return (
        <AnimatedPage key={`album-detail-${albumId}`}>
            <div className={styles.layout} ref={previewTarget}>
                <div className={styles.back}>
                    <DetailBackButton fallback={AppRoute.LIBRARY_ALBUMS} title={album.name} />
                </div>
                {/* Scrolls the single column; the wide layout scrolls each page of the gatefold */}
                <NativeScrollArea noHeader style={{ flex: 1, height: 'auto', minHeight: 0 }}>
                    <div className={styles.spread}>
                        <section className={styles.notes} ref={notesRef}>
                            <div className={styles.sleeve}>
                                <header className={styles.head}>
                                    <h1
                                        className={styles.title}
                                        data-compact={album.name.length > 27 || undefined}
                                    >
                                        {typeset(album.name)}
                                    </h1>
                                    {programme?.cast.length ? (
                                        <ProgrammeCast cast={programme.cast} />
                                    ) : (
                                        <div
                                            className={styles.artist}
                                            data-coming={isComing || undefined}
                                        >
                                            <JoinedArtists
                                                artistName={album.albumArtistName}
                                                artists={album.albumArtists}
                                                {...ARTIST_LINK_PROPS}
                                            />
                                        </div>
                                    )}
                                </header>
                                <div className={styles.margin}>
                                    {tagged && (
                                        <SceneNote
                                            albums={tagged}
                                            artists={album.albumArtists}
                                            className={styles.scene}
                                            kind="album"
                                            serverId={album._serverId}
                                        />
                                    )}
                                    <div
                                        className={styles.facts}
                                        data-coming={isComing || undefined}
                                    >
                                        {facts.map((fact) => (
                                            <span key={String(fact)}>{fact}</span>
                                        ))}
                                    </div>
                                </div>
                                {/* The pose without the class, which would straighten it on hover */}
                                <div
                                    className={styles.cover}
                                    data-compilation={
                                        isVariousArtists(album.albumArtistName ?? '') || undefined
                                    }
                                    data-cover-of={albumPath(albumId)}
                                    ref={landingRef}
                                    style={albumArtProps(album.imageId || album.id).style}
                                >
                                    <ItemImage
                                        animatedImageId={album.animatedImageId}
                                        enableDebounce={false}
                                        enableViewport={false}
                                        explicitStatus={album.explicitStatus}
                                        fetchPriority="high"
                                        framed
                                        id={album.imageId}
                                        itemType={LibraryItem.ALBUM}
                                        serverId={album._serverId}
                                        size={coverSize}
                                        src={album.imageUrl}
                                        thumbHash={album.thumbHash}
                                    />
                                </div>
                                {description && (
                                    <div className={styles.description}>
                                        {description.split('\n\n').map((paragraph, index) => (
                                            <p key={index}>{paragraph}</p>
                                        ))}
                                    </div>
                                )}
                                <div className={styles.links}>
                                    <WalnutExternalLinks
                                        albumArtist={album.albumArtistName}
                                        albumName={album.name}
                                        kind="album"
                                        mbzId={album.mbzId}
                                        mbzReleaseGroupId={album.mbzReleaseGroupId}
                                    />
                                </div>
                            </div>
                        </section>
                        <svg
                            aria-hidden
                            className={styles.fold}
                            preserveAspectRatio="none"
                            viewBox="0 0 5 100"
                        >
                            <path d="M2.6 0Q1.9 26 2.8 52T2.3 100" />
                        </svg>
                        <section className={styles.tracks} ref={tracksRef}>
                            <div className={styles.songlist}>
                                <DetailActions item={album} onPlay={playAlbum}>
                                    {songs?.length ? (
                                        <AlbumFiles
                                            imageId={album.imageId}
                                            previewTarget={previewTarget}
                                            serverId={album._serverId}
                                            songs={songs}
                                        />
                                    ) : null}
                                </DetailActions>
                                <div className={styles.songs}>
                                    {!songs || !isProgrammeKnown ? (
                                        <Skeleton borderRadius="7px" count={8} height={38} />
                                    ) : programme ? (
                                        <AlbumProgramme
                                            album={album}
                                            programme={programme}
                                            songs={songs}
                                        />
                                    ) : (
                                        <TrackList
                                            albumArtistName={album.albumArtistName}
                                            albumArtists={album.albumArtists}
                                            songs={songs}
                                        />
                                    )}
                                </div>
                            </div>
                            {!detailQuery.isPlaceholderData && album.albumArtists[0]?.id && (
                                <MoreFromArtist
                                    albumId={album.id}
                                    artist={album.albumArtists[0]}
                                    serverId={album._serverId}
                                />
                            )}
                        </section>
                    </div>
                </NativeScrollArea>
            </div>
        </AnimatedPage>
    );
};

const AlbumDetailRouteWithBoundary = () => (
    <PageErrorBoundary>
        <AlbumDetailRoute />
    </PageErrorBoundary>
);

export default AlbumDetailRouteWithBoundary;
