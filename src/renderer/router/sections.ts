import { AppRoute } from '/@/renderer/router/routes';
import { ServerFeature } from '/@/shared/types/features-types';

// The main views, from top to bottom in the sidebar
export const SECTIONS = [
    {
        icon: 'sidebarHome',
        label: 'page.sidebar.home',
        match: [AppRoute.HOME],
        to: AppRoute.HOME,
    },
    {
        icon: 'sidebarArtists',
        label: 'page.sidebar.artists',
        match: [AppRoute.LIBRARY_ALBUM_ARTISTS, AppRoute.LIBRARY_ARTISTS],
        to: AppRoute.LIBRARY_ALBUM_ARTISTS,
    },
    {
        icon: 'sidebarAlbums',
        label: 'page.sidebar.albums',
        match: [AppRoute.LIBRARY_ALBUMS],
        to: AppRoute.LIBRARY_ALBUMS,
    },
    {
        // Only servers with a copy of the library know about them
        feature: ServerFeature.LIBRARY_SYNC,
        icon: 'sidebarPieces',
        label: 'page.sidebar.pieces',
        match: [AppRoute.LIBRARY_PIECES],
        to: AppRoute.LIBRARY_PIECES,
    },
    {
        icon: 'sidebarCompilations',
        label: 'page.sidebar.compilations',
        match: [AppRoute.LIBRARY_COMPILATIONS],
        to: AppRoute.LIBRARY_COMPILATIONS,
    },
    {
        icon: 'sidebarTracks',
        label: 'page.sidebar.tracks',
        match: [AppRoute.LIBRARY_TRACKS, AppRoute.LIBRARY_SONGS],
        to: AppRoute.LIBRARY_TRACKS,
    },
    {
        icon: 'sidebarGenres',
        label: 'page.sidebar.genres',
        match: [AppRoute.LIBRARY_GENRES],
        to: AppRoute.LIBRARY_GENRES,
    },
] as const;

// Position in the sidebar of the section a page belongs to, or -1 if it has none
export const getSection = (pathname: string) =>
    SECTIONS.findIndex(({ match }) =>
        match.some(
            (route) =>
                pathname === route ||
                // Everything starts with the path of the home page
                (route !== AppRoute.HOME && pathname.startsWith(`${route}/`)),
        ),
    );

// Which way the pages move from one to the other: 1 if the section is further down in the sidebar,
// -1 if it is further up, and 0 if it is the same one or there is none
export const getDirection = (from: string, to: string) => {
    const [start, end] = [getSection(from), getSection(to)];
    return start < 0 || end < 0 ? 0 : Math.sign(end - start);
};
