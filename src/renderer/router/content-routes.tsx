import { lazy } from 'react';
import { Route, Routes } from 'react-router';

import { AppRoute } from '/@/renderer/router/routes';

const NowPlayingRoute = lazy(
    () => import('/@/renderer/features/now-playing/routes/now-playing-route'),
);

const AlbumListRoute = lazy(() => import('/@/renderer/features/albums/routes/album-list-route'));
const CompilationsRoute = lazy(
    () => import('/@/renderer/features/albums/routes/compilations-route'),
);

const SongListRoute = lazy(() => import('/@/renderer/features/songs/routes/song-list-route'));
const LibraryTracksRoute = lazy(
    () => import('/@/renderer/features/songs/routes/library-tracks-route'),
);

const PlaylistDetailSongListRoute = lazy(
    () => import('/@/renderer/features/playlists/routes/playlist-detail-song-list-route'),
);

const PlaylistListRoute = lazy(
    () => import('/@/renderer/features/playlists/routes/playlist-list-route'),
);

const InvalidRoute = lazy(
    () => import('/@/renderer/features/action-required/routes/invalid-route'),
);

const HomeRoute = lazy(() => import('/@/renderer/features/home/routes/home-route'));

const ArtistListRoute = lazy(() => import('/@/renderer/features/artists/routes/artist-list-route'));

const AlbumArtistListRoute = lazy(
    () => import('/@/renderer/features/artists/routes/album-artist-list-route'),
);

const AlbumArtistDetailRoute = lazy(
    () => import('/@/renderer/features/artists/routes/album-artist-detail-route'),
);

const AlbumArtistDetailTopSongsListRoute = lazy(
    () => import('/@/renderer/features/artists/routes/album-artist-detail-top-songs-list-route'),
);

const AlbumArtistDetailFavoriteSongsListRoute = lazy(
    () =>
        import('/@/renderer/features/artists/routes/album-artist-detail-favorite-songs-list-route'),
);

type AlbumDetailModule = typeof import('/@/renderer/features/albums/routes/album-detail-route');
let albumDetail: AlbumDetailModule | undefined;

// Called ahead of time, so that the cover of the first album does not fly to an empty page
export const loadAlbumDetail = async () =>
    (albumDetail ??= await import('/@/renderer/features/albums/routes/album-detail-route'));

// React shows the spinner for at least 300 ms after any promise, even one that is already
// resolved. Calling back at once keeps it from waiting.
const AlbumDetailRoute = lazy(() =>
    albumDetail
        ? ({
              then: (resolve: (module: AlbumDetailModule) => void) => resolve(albumDetail!),
          } as Promise<AlbumDetailModule>)
        : loadAlbumDetail(),
);

const DummyAlbumDetailRoute = lazy(
    () => import('/@/renderer/features/albums/routes/dummy-album-detail-route'),
);

const GenreListRoute = lazy(() => import('/@/renderer/features/genres/routes/genre-list-route'));

const GenreDetailRoute = lazy(
    () => import('/@/renderer/features/genres/routes/genre-detail-route'),
);

const RadioListRoute = lazy(() => import('/@/renderer/features/radio/routes/radio-list-route'));

const SearchRoute = lazy(() => import('/@/renderer/features/search/routes/search-route'));

const FavoritesRoute = lazy(() => import('/@/renderer/features/favorites/routes/favorites-route'));

const SettingsRoute = lazy(() => import('/@/renderer/features/settings/routes/settings-route'));

export const ContentRoutes = () => (
    <Routes>
        <Route element={<HomeRoute />} index />
        <Route element={<HomeRoute />} path={AppRoute.HOME} />
        <Route element={<SearchRoute />} path={AppRoute.SEARCH} />
        <Route element={<FavoritesRoute />} path={AppRoute.FAVORITES} />
        <Route element={<SettingsRoute />} path={AppRoute.SETTINGS} />
        <Route element={<NowPlayingRoute />} path={AppRoute.NOW_PLAYING} />
        <Route element={<CompilationsRoute />} path={AppRoute.LIBRARY_COMPILATIONS} />
        <Route path={AppRoute.LIBRARY_GENRES}>
            <Route element={<GenreListRoute />} index />
            <Route element={<GenreDetailRoute />} path={AppRoute.LIBRARY_GENRES_DETAIL} />
        </Route>
        <Route element={<AlbumListRoute />} path={AppRoute.LIBRARY_ALBUMS} />
        <Route element={<AlbumDetailRoute />} path={AppRoute.LIBRARY_ALBUMS_DETAIL} />
        <Route element={<ArtistListRoute />} path={AppRoute.LIBRARY_ARTISTS} />
        <Route path={AppRoute.LIBRARY_ARTISTS_DETAIL}>
            <Route element={<AlbumArtistDetailRoute />} index />
            <Route
                element={<AlbumListRoute />}
                path={AppRoute.LIBRARY_ARTISTS_DETAIL_DISCOGRAPHY}
            />
            <Route element={<SongListRoute />} path={AppRoute.LIBRARY_ARTISTS_DETAIL_SONGS} />
            <Route
                element={<AlbumArtistDetailTopSongsListRoute />}
                path={AppRoute.LIBRARY_ARTISTS_DETAIL_TOP_SONGS}
            />
            <Route
                element={<AlbumArtistDetailFavoriteSongsListRoute />}
                path={AppRoute.LIBRARY_ARTISTS_DETAIL_FAVORITE_SONGS}
            />
        </Route>
        <Route element={<DummyAlbumDetailRoute />} path={AppRoute.FAKE_LIBRARY_ALBUM_DETAILS} />
        <Route element={<LibraryTracksRoute />} path={AppRoute.LIBRARY_TRACKS} />
        <Route element={<SongListRoute />} path={AppRoute.LIBRARY_SONGS} />
        <Route element={<PlaylistListRoute />} path={AppRoute.PLAYLISTS} />
        <Route element={<RadioListRoute />} path={AppRoute.RADIO} />
        <Route element={<PlaylistDetailSongListRoute />} path={AppRoute.PLAYLISTS_DETAIL_SONGS} />
        <Route path={AppRoute.LIBRARY_ALBUM_ARTISTS}>
            <Route element={<AlbumArtistListRoute />} index />
            <Route path={AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL}>
                <Route element={<AlbumArtistDetailRoute />} index />
                <Route
                    element={<AlbumListRoute />}
                    path={AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL_DISCOGRAPHY}
                />
                <Route
                    element={<SongListRoute />}
                    path={AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL_SONGS}
                />
                <Route
                    element={<AlbumArtistDetailTopSongsListRoute />}
                    path={AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL_TOP_SONGS}
                />
                <Route
                    element={<AlbumArtistDetailFavoriteSongsListRoute />}
                    path={AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL_FAVORITE_SONGS}
                />
            </Route>
        </Route>
        <Route element={<InvalidRoute />} path="*" />
    </Routes>
);
