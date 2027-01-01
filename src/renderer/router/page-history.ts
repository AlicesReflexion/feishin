import { TFunction } from 'i18next';
import { useContext, useLayoutEffect } from 'react';
import { matchPath, NavigateFunction, useLocation } from 'react-router';

import { PageContext } from '/@/renderer/router/page-context';
import { AppRoute } from '/@/renderer/router/routes';

const labels = {
    [AppRoute.FAVORITES]: 'page.sidebar.favorites',
    [AppRoute.HOME]: 'page.sidebar.home',
    [AppRoute.LIBRARY_ALBUM_ARTISTS]: 'page.sidebar.artists',
    [AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL_DISCOGRAPHY]: 'page.sidebar.albums',
    [AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL_FAVORITE_SONGS]: 'page.albumArtistDetail.favoriteSongs',
    [AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL_SONGS]: 'page.sidebar.tracks',
    [AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL_TOP_SONGS]: 'page.albumArtistDetail.topSongs',
    [AppRoute.LIBRARY_ALBUMS]: 'page.sidebar.albums',
    [AppRoute.LIBRARY_ARTISTS]: 'page.sidebar.artists',
    [AppRoute.LIBRARY_ARTISTS_DETAIL_DISCOGRAPHY]: 'page.sidebar.albums',
    [AppRoute.LIBRARY_ARTISTS_DETAIL_FAVORITE_SONGS]: 'page.albumArtistDetail.favoriteSongs',
    [AppRoute.LIBRARY_ARTISTS_DETAIL_SONGS]: 'page.sidebar.tracks',
    [AppRoute.LIBRARY_ARTISTS_DETAIL_TOP_SONGS]: 'page.albumArtistDetail.topSongs',
    [AppRoute.LIBRARY_COMPILATIONS]: 'page.sidebar.compilations',
    [AppRoute.LIBRARY_GENRES]: 'page.sidebar.genres',
    [AppRoute.LIBRARY_PIECES]: 'page.sidebar.pieces',
    [AppRoute.LIBRARY_SONGS]: 'page.sidebar.tracks',
    [AppRoute.LIBRARY_TRACKS]: 'page.sidebar.tracks',
    [AppRoute.NOW_PLAYING]: 'page.sidebar.nowPlaying',
    [AppRoute.PLAYLISTS]: 'page.sidebar.playlists',
    [AppRoute.RADIO]: 'page.sidebar.radio',
    [AppRoute.SEARCH]: 'page.sidebar.search',
    [AppRoute.SETTINGS]: 'page.sidebar.settings',
};

export type DetailFallback =
    | AppRoute.LIBRARY_ALBUM_ARTISTS
    | AppRoute.LIBRARY_ALBUMS
    | AppRoute.LIBRARY_ARTISTS
    | AppRoute.LIBRARY_PIECES;
type Page = { key: string; pathname: string; title?: string };

// HashRouter's index follows Back, Forward and replace. Cache only labels, never scroll
// positions or navigation targets. A new key at the same index supersedes the old page.
const pages = new Map<number, Page>();

export function getBackAction(
    index: number,
    fallback: DetailFallback,
    navigate: NavigateFunction,
    t: TFunction,
) {
    if (index === 0) {
        return { goBack: () => navigate(fallback, { replace: true }), label: t(labels[fallback]) };
    }

    const previous = pages.get(index - 1);
    const label =
        previous &&
        Object.entries(labels).find(([pattern]) => matchPath(pattern, previous.pathname))?.[1];
    return { goBack: () => navigate(-1), label: previous?.title || t(label ?? 'common.back') };
}

// Encoded, like in a link
export const getPreviousPath = (index: number) => pages.get(index - 1)?.pathname;

export function rememberPage(index: number, page: Page) {
    if (!page.title && pages.get(index)?.key === page.key) return;
    pages.delete(index);
    pages.set(index, page);
    if (pages.size > 50) pages.delete(pages.keys().next().value!);
}

export function usePageHistory(title?: string) {
    const { key, pathname } = useLocation();
    const pageIndex = useContext(PageContext).idx;
    const index = pageIndex ?? window.history.state?.idx ?? 0;
    useLayoutEffect(() => {
        rememberPage(index, { key, pathname, title });
    }, [index, key, pathname, title]);
    return index;
}
