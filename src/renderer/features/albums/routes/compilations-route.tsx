import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { ALBUM_PAGE_SIZE, ALBUM_SORTS } from '/@/renderer/features/albums/api/album-api';
import grid from '/@/renderer/features/albums/components/walnut-album-grid.module.css';
import { artistPageQuery, artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useLibraryFavorites } from '/@/renderer/features/shared/components/walnut/use-library-favorites';
import {
    gridObserverOptions,
    WalnutAlbumTile,
} from '/@/renderer/features/shared/components/walnut/walnut-components';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { isVariousArtists, VARIOUS_ARTISTS } from '/@/renderer/features/shared/utils';
import { songsQueries } from '/@/renderer/features/songs/api/songs-api';
import {
    LibraryTrackTable,
    TrackSortMenu,
    trackSorts,
    useTrackSort,
} from '/@/renderer/features/songs/components/library-track-table';
import table from '/@/renderer/features/songs/components/library-track-table.module.css';
import { useCurrentServerId } from '/@/renderer/store';
import { sortAlbumList, sortSongList } from '/@/shared/api/utils';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { Spinner } from '/@/shared/components/spinner/spinner';
import {
    Album,
    AlbumArtist,
    LibraryItem,
    SongListSort,
    SortOrder,
} from '/@/shared/types/domain-types';

const albumSorts = ['recentlyAdded', 'releaseYear', 'title', 'mostPlayed'] as const;

const CompilationGrid = ({
    albums,
    scrollRef,
}: {
    albums: Album[];
    scrollRef: RefObject<HTMLDivElement | null>;
}) => {
    const { t } = useTranslation();
    const [shown, setShown] = useState(ALBUM_PAGE_SIZE);
    const sentinel = useRef<HTMLDivElement>(null);
    const more = shown < albums.length;
    useEffect(() => {
        if (!more || !sentinel.current) return;
        const observer = new IntersectionObserver(
            ([entry]) => entry.isIntersecting && setShown((n) => n + ALBUM_PAGE_SIZE),
            gridObserverOptions(scrollRef.current),
        );
        observer.observe(sentinel.current);
        return () => observer.disconnect();
    }, [more, scrollRef, shown]);
    return (
        <>
            <div className={walnut.albumGrid}>
                {albums.slice(0, shown).map((album) => (
                    <div className={grid.item} key={album.id}>
                        <WalnutAlbumTile
                            album={album}
                            subtitle={[
                                album.releaseYear,
                                album.songCount != null &&
                                    t('entity.trackWithCount', { count: album.songCount }),
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        />
                    </div>
                ))}
            </div>

            {more && (
                <div className={walnut.more} ref={sentinel}>
                    <button
                        className={walnut.moreButton}
                        onClick={() => setShown((n) => n + ALBUM_PAGE_SIZE)}
                        type="button"
                    >
                        {t('page.albumList.loadMore')}
                    </button>
                </div>
            )}
        </>
    );
};

const Compilations = () => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId();
    const scrollRef = useRef<HTMLDivElement>(null);
    const [params, setParams] = useSearchParams();
    const showTracks = params.get('tab') === 'tracks';
    const { favorite, favoriteButton } = useLibraryFavorites();
    const trackSort = useTrackSort('album');
    const albumSort = albumSorts.find((key) => key === params.get('sort')) ?? 'recentlyAdded';
    const changeParam = (key: string, value: string) => {
        const next = new URLSearchParams(params);
        next.set(key, value);
        setParams(next, { replace: true });
    };

    // Artist links already carry the server's exact ID. Sidebar visits resolve it
    // by exact album-artist name, never by a fuzzy match or a track credit.
    const location = useLocation();
    const [source] = useState<AlbumArtist | undefined>(location.state?.item);
    const knownId =
        source?._serverId === serverId &&
        source._itemType === LibraryItem.ALBUM_ARTIST &&
        isVariousArtists(source.name)
            ? source.id
            : undefined;
    const lookup = useQuery({
        ...artistsQueries.albumArtistList({
            query: artistPageQuery('name', 0, VARIOUS_ARTISTS),
            serverId,
        }),
        enabled: !!serverId && !knownId,
        select: (result) => result.items.find((artist) => isVariousArtists(artist.name))?.id,
    });
    const artistId = knownId ?? lookup.data;
    const releases = useQuery({
        ...artistsQueries.albumArtistAlbums({ id: artistId ?? '', serverId }),
        enabled: !!artistId,
    });

    // Keep every album ID when showing favorite tracks. A favorite track need
    // not belong to a favorite album.
    const albums = useMemo(
        () =>
            releases.data?.items.filter((album) =>
                album.albumArtists.length
                    ? album.albumArtists.some((artist) => artist.id === artistId)
                    : !album.albumArtistName || isVariousArtists(album.albumArtistName),
            ) ?? [],
        [artistId, releases.data],
    );
    const albumIds = useMemo(() => albums.map((album) => album.id), [albums]);
    const songs = useQuery({
        ...songsQueries.list({
            query: {
                albumIds,
                limit: -1,
                sortBy: SongListSort.ALBUM,
                sortOrder: SortOrder.ASC,
                startIndex: 0,
            },
            serverId,
        }),
        enabled: showTracks && albumIds.length > 0,
    });

    const visibleAlbums = useMemo(() => {
        const items = favorite ? albums.filter((album) => album.userFavorite) : albums;
        const { sortBy, sortOrder } = ALBUM_SORTS[albumSort];
        return showTracks ? items : sortAlbumList(items, sortBy, sortOrder);
    }, [albumSort, albums, favorite, showTracks]);

    const tracks = useMemo(() => {
        const items = songs.data?.items ?? [];
        const filtered = favorite ? items.filter((song) => song.userFavorite) : items;
        const { sortBy, sortOrder } = trackSorts[trackSort.sort];
        return showTracks ? sortSongList(filtered, sortBy, sortOrder) : filtered;
    }, [favorite, showTracks, songs.data, trackSort.sort]);

    // Avoid loading the entire track list just to render a tab label.
    const trackCount = songs.data
        ? tracks.length
        : !favorite && albums.every((album) => album.songCount != null)
          ? albums.reduce((sum, album) => sum + (album.songCount ?? 0), 0)
          : undefined;
    const failed =
        !knownId && lookup.isError
            ? lookup
            : releases.isError
              ? releases
              : showTracks && songs.isError
                ? songs
                : null;
    const loading = lookup.isLoading || releases.isLoading || (showTracks && songs.isLoading);
    const tabs = [
        { count: visibleAlbums.length, key: 'albums', label: t('page.sidebar.albums') },
        { count: trackCount, key: 'tracks', label: t('page.sidebar.tracks') },
    ];
    const header = (
        <>
            <div className={walnut.pagehead}>
                <h1 className={walnut.title}>{t('page.sidebar.compilations')}</h1>
                <div className={walnut.controls}>
                    {favoriteButton}
                    {showTracks ? (
                        <TrackSortMenu {...trackSort} />
                    ) : (
                        <DropdownMenu position="bottom-end">
                            <DropdownMenu.Target>
                                <button
                                    aria-label={
                                        t('common.sort') + ' ' + t(ALBUM_SORTS[albumSort].label)
                                    }
                                    className={walnut.sort}
                                    type="button"
                                >
                                    {t(ALBUM_SORTS[albumSort].label)}
                                    <Icon icon="arrowDownS" size={17} />
                                </button>
                            </DropdownMenu.Target>
                            <DropdownMenu.Dropdown>
                                {albumSorts.map((key) => (
                                    <DropdownMenu.Item
                                        isSelected={key === albumSort}
                                        key={key}
                                        onClick={() => changeParam('sort', key)}
                                    >
                                        {t(ALBUM_SORTS[key].label)}
                                    </DropdownMenu.Item>
                                ))}
                            </DropdownMenu.Dropdown>
                        </DropdownMenu>
                    )}
                </div>
            </div>
            <div className={walnut.tabs}>
                {tabs.map(({ count, key, label }) => (
                    <button
                        aria-pressed={showTracks === (key === 'tracks')}
                        className={walnut.tab}
                        key={key}
                        onClick={() => changeParam('tab', key)}
                        type="button"
                    >
                        {label}
                        {count != null && !lookup.isLoading && !releases.isLoading && !failed && (
                            <span className={walnut.count}>{count}</span>
                        )}
                    </button>
                ))}
            </div>
        </>
    );

    let body;
    if (failed) {
        body = (
            <div className={walnut.more}>
                <span className={walnut.error}>{t('error.genericError')}</span>
                <button
                    className={walnut.moreButton}
                    onClick={() => failed.refetch()}
                    type="button"
                >
                    {t('common.retry')}
                </button>
            </div>
        );
    } else if (loading) {
        body = <Spinner container />;
    } else if (!albums.length) {
        body = <p className={walnut.empty}>{t('page.compilations.empty')}</p>;
    } else if (showTracks) {
        body = tracks.length ? (
            <LibraryTrackTable
                key={trackSort.sort + String(favorite)}
                {...trackSort}
                tracks={tracks}
            />
        ) : (
            <p className={walnut.empty}>
                {t(favorite ? 'page.favorites.emptyTracks' : 'common.noResultsFromQuery')}
            </p>
        );
    } else {
        body = visibleAlbums.length ? (
            <CompilationGrid
                albums={visibleAlbums}
                key={albumSort + String(favorite)}
                scrollRef={scrollRef}
            />
        ) : (
            <p className={walnut.empty}>{t('page.favorites.emptyAlbums')}</p>
        );
    }
    const page = (
        <div className={clsx(walnut.page, walnut.pageWide, showTracks && table.page)}>
            {header}
            {body}
        </div>
    );
    return (
        <AnimatedPage>
            {showTracks ? (
                page
            ) : (
                <NativeScrollArea noHeader ref={scrollRef}>
                    {page}
                </NativeScrollArea>
            )}
        </AnimatedPage>
    );
};

const CompilationsRoute = () => (
    <PageErrorBoundary>
        <Compilations />
    </PageErrorBoundary>
);
export default CompilationsRoute;
