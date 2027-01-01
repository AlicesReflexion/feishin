import { useQuery } from '@tanstack/react-query';
import partition from 'lodash/partition';
import { ReactNode, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import discographyStyles from '../components/artist-discography.module.css';
import styles from './album-artist-detail-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { ArtistDiscography } from '/@/renderer/features/artists/components/artist-discography';
import { ArtistRecordSkeleton } from '/@/renderer/features/artists/components/artist-record';
import {
    groupRecords,
    isEp,
    newestFirst,
    recordYear,
} from '/@/renderer/features/artists/utils/discography';
import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import {
    ComposerLife,
    ComposerPeriod,
} from '/@/renderer/features/classical/components/composer-life';
import { ComposerWorks } from '/@/renderer/features/classical/components/composer-works';
import { SceneNote } from '/@/renderer/features/genres/components/scene-note';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { DetailActions } from '/@/renderer/features/shared/components/walnut/detail-actions';
import { DetailBackButton } from '/@/renderer/features/shared/components/walnut/detail-back-button';
import { plainBiography } from '/@/renderer/features/shared/components/walnut/walnut-biography';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { WalnutExternalLinks } from '/@/renderer/features/shared/components/walnut/walnut-external-links';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { landingRef } from '/@/renderer/features/shared/cover-flight/cover-flight';
import {
    PORTRAIT_WIDTH,
    useDetailCoverSize,
} from '/@/renderer/features/shared/hooks/use-detail-cover-size';
import { isVariousArtists } from '/@/renderer/features/shared/utils';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServer, useCurrentServerId } from '/@/renderer/store';
import { typeset } from '/@/renderer/utils/typeset';
import { hasFeature } from '/@/shared/api/utils';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Album, AlbumArtist, LibraryItem } from '/@/shared/types/domain-types';
import { ServerFeature } from '/@/shared/types/features-types';
import { Play } from '/@/shared/types/types';

// "29 albums, 3 EPs, 2012 to 2026"
const Facts = ({ records }: { records: Album[] }) => {
    const { t } = useTranslation();
    const albums = groupRecords(records).find(({ group }) => group === 'albums')?.records ?? [];
    const eps = albums.filter(isEp).length;
    const years = records.map(recordYear).filter(Boolean);
    const [from, to] = [years.at(-1), years[0]];

    return [
        albums.length > eps && t('entity.albumWithCount', { count: albums.length - eps }),
        eps > 0 && t('entity.epWithCount', { count: eps }),
        from === to ? to : t('page.albumArtistDetail.activeYears', { from, to }),
    ]
        .filter(Boolean)
        .join(', ');
};

const AlbumArtistDetailRoute = () => {
    const { t } = useTranslation();
    const { albumArtistId, artistId } = useParams() as {
        albumArtistId?: string;
        artistId?: string;
    };
    const routeId = (artistId || albumArtistId) as string;
    const serverId = useCurrentServerId() ?? '';
    const { addToQueueByFetch } = usePlayer();
    const previewRef = useRef<HTMLDivElement>(null);
    const hasPieces = hasFeature(useCurrentServer(), ServerFeature.LIBRARY_SYNC);
    const portraitSize = useDetailCoverSize(PORTRAIT_WIDTH);

    // The clicked artist card (router state) is placeholder data so the hero renders on the
    // first frame. On Subsonic detail and albums share one getArtist.view request in the controller.
    const item = useLocation().state?.item as AlbumArtist | undefined;

    const detailQuery = useQuery({
        ...artistsQueries.albumArtistDetail({ query: { id: routeId }, serverId }),
        placeholderData:
            item?._itemType === LibraryItem.ALBUM_ARTIST &&
            item.id === routeId &&
            item._serverId === serverId
                ? item
                : undefined,
        retry: 2,
    });
    const artist = detailQuery.data;
    const compilation = artist && isVariousArtists(artist.name);
    // Unlike the default, these don't take the whole page down when they fail
    const albumsQuery = useQuery({
        ...artistsQueries.albumArtistAlbums({ id: routeId, serverId }),
        // Load in parallel on direct links. Compilations uses the same album query key.
        enabled: !!serverId && !compilation,
        retry: 2,
        throwOnError: false,
    });
    const infoQuery = useQuery({
        ...artistsQueries.albumArtistInfo({ query: { id: routeId, limit: 10 }, serverId }),
        enabled: !!serverId && !compilation,
        retry: 2,
        throwOnError: false,
    });
    const worksQuery = useQuery({
        ...classicalQueries.composer(serverId, routeId),
        enabled: hasPieces && !compilation,
        throwOnError: false,
    });
    // Only the page of a composer is arranged in another way, so nothing moves afterwards
    const isArranged = !worksQuery.isLoading || worksQuery.failureCount > 0;
    // The music of some is only in the library as records of their own, which say nothing of pieces
    const works = worksQuery.data?.pieces.some(({ recordingCount }) => recordingCount > 0)
        ? worksQuery.data
        : null;
    // Others recorded these, so it says little when their albums came out
    const composer = works && !works.hasOwnRecords ? works.composer : null;
    const albumItems = albumsQuery.data?.items;
    const artistRecordId = artist?.id;
    // Records credited to someone else (compilations, features) go under "Appears on"
    const [own, appearsOn] = useMemo(
        () =>
            albumItems
                ? partition(
                      newestFirst(albumItems),
                      (album) =>
                          album.albumArtists.length === 0 ||
                          album.albumArtists.some((a) => a.id === artistRecordId),
                  )
                : [],
        [albumItems, artistRecordId],
    );
    const rawBiography = infoQuery.data?.biography || artist?.biography;
    const biography = useMemo(() => typeset(plainBiography(rawBiography)), [rawBiography]);

    if (!artist) {
        if (detailQuery.isError) throw detailQuery.error;
        return <Spinner container />;
    }

    if (compilation) {
        return <Navigate replace state={{ item: artist }} to={AppRoute.LIBRARY_COMPILATIONS} />;
    }

    const related = (infoQuery.data?.similarArtists ?? artist.similarArtists ?? []).filter(
        (similar) => similar.id !== artist.id,
    );

    let discography: ReactNode = (
        <>
            <div className={discographyStyles.bar} />
            <div className={discographyStyles.records}>
                {Array.from({ length: 6 }, (_, i) => (
                    <ArtistRecordSkeleton key={i} />
                ))}
            </div>
        </>
    );
    if (own && appearsOn && isArranged) {
        discography = <ArtistDiscography appearsOn={appearsOn} records={own} />;
    } else if (albumsQuery.isError) {
        discography = (
            <div className={walnut.more}>
                <span className={walnut.error}>{t('error.genericError')}</span>
                <button
                    className={walnut.moreButton}
                    onClick={() => albumsQuery.refetch()}
                    type="button"
                >
                    {t('common.retry')}
                </button>
            </div>
        );
    }

    return (
        <AnimatedPage key={`album-artist-detail-${routeId}`}>
            <div className={styles.layout}>
                <div className={styles.back}>
                    <DetailBackButton
                        fallback={
                            artistId ? AppRoute.LIBRARY_ARTISTS : AppRoute.LIBRARY_ALBUM_ARTISTS
                        }
                        title={artist.name}
                    />
                </div>
                <div className={styles.scroll}>
                    <NativeScrollArea noHeader style={{ height: '100%' }}>
                        <div className={styles.page}>
                            <div className={styles.preview} ref={previewRef} />
                            <header className={styles.banner}>
                                <div
                                    className={styles.portrait}
                                    data-cover-of={artistPath(routeId)}
                                    ref={landingRef}
                                >
                                    <ItemImage
                                        enableDebounce={false}
                                        enableViewport={false}
                                        fetchPriority="high"
                                        id={artist.imageId}
                                        itemType={LibraryItem.ALBUM_ARTIST}
                                        serverId={artist._serverId}
                                        size={portraitSize}
                                        src={artist.imageUrl}
                                        thumbHash={artist.thumbHash}
                                    />
                                </div>
                                <div className={styles.head}>
                                    <p className={styles.facts}>
                                        {composer ? (
                                            <ComposerLife composer={composer} />
                                        ) : (
                                            own && isArranged && <Facts records={own} />
                                        )}
                                    </p>
                                    <h1 className={styles.name}>{typeset(artist.name)}</h1>
                                    {composer && <ComposerPeriod composer={composer} />}
                                    {own && !composer && isArranged && (
                                        <SceneNote
                                            albums={own}
                                            artists={[artist]}
                                            className={styles.scene}
                                            kind="artist"
                                            serverId={artist._serverId}
                                        />
                                    )}
                                    <div className={styles.actions}>
                                        <DetailActions
                                            favoriteDisabled={detailQuery.isPlaceholderData}
                                            item={artist}
                                            onPlay={() =>
                                                addToQueueByFetch(
                                                    artist._serverId,
                                                    [routeId],
                                                    LibraryItem.ALBUM_ARTIST,
                                                    Play.NOW,
                                                )
                                            }
                                        />
                                        <WalnutExternalLinks
                                            artistName={artist.name}
                                            kind="artist"
                                            mbzId={artist.mbz}
                                        />
                                    </div>
                                </div>
                                {/* Takes its place before it arrives, so the name doesn't wrap late */}
                                {(biography || infoQuery.isPending) && (
                                    <div className={styles.biography}>
                                        {biography.split('\n\n').map((paragraph, index) => (
                                            <p key={index}>{paragraph}</p>
                                        ))}
                                    </div>
                                )}
                            </header>
                            {composer && works && (
                                <ComposerWorks previewRef={previewRef} works={works} />
                            )}
                            {discography}
                            {!composer && works && (
                                <section className={discographyStyles.section}>
                                    <h2 className={discographyStyles.heading}>
                                        {t('page.classical.works')}
                                    </h2>
                                    <ComposerWorks previewRef={previewRef} works={works} />
                                </section>
                            )}
                            {related.length > 0 && (
                                <section className={discographyStyles.section}>
                                    <h2 className={discographyStyles.heading}>
                                        {t('page.albumArtistDetail.relatedArtists')}
                                    </h2>
                                    <div className={styles.related}>
                                        {related.map((similar) => (
                                            <Link
                                                className={styles.relatedArtist}
                                                key={similar.id}
                                                to={artistPath(similar.id)}
                                            >
                                                <span className={styles.relatedPortrait}>
                                                    <ItemImage
                                                        id={similar.imageId}
                                                        itemType={LibraryItem.ALBUM_ARTIST}
                                                        serverId={artist._serverId}
                                                        src={similar.imageUrl}
                                                        type="table"
                                                    />
                                                </span>
                                                {typeset(similar.name)}
                                            </Link>
                                        ))}
                                    </div>
                                </section>
                            )}
                        </div>
                    </NativeScrollArea>
                </div>
            </div>
        </AnimatedPage>
    );
};

const AlbumArtistDetailRouteWithBoundary = () => (
    <PageErrorBoundary>
        <AlbumArtistDetailRoute />
    </PageErrorBoundary>
);

export default AlbumArtistDetailRouteWithBoundary;
