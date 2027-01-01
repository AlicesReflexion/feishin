import { useQuery } from '@tanstack/react-query';
import { useReducedMotion } from 'motion/react';
import { CSSProperties, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import styles from './command-palette.module.css';

import { api } from '/@/renderer/api';
import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { artistPageQuery, artistsQueries } from '/@/renderer/features/artists/api/artists-api';
import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import { getOpus } from '/@/renderer/features/classical/utils/piece-facts';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';
import {
    ContextMenuCommand,
    ContextMenuController,
} from '/@/renderer/features/context-menu/context-menu-controller';
import { genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { GenreIcon } from '/@/renderer/features/genres/components/genre-icon';
import { getTone } from '/@/renderer/features/genres/utils/genre-look';
import { GenreCounts, getGenrePath } from '/@/renderer/features/genres/utils/genre-tree';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { searchQueries } from '/@/renderer/features/search/api/search-api';
import { ARTIST_LIMIT, artistMatches, nameRank } from '/@/renderer/features/search/artist-matches';
import { genreMatches, genreRank } from '/@/renderer/features/search/genre-matches';
import { PIECE_LIMIT, pieceRank } from '/@/renderer/features/search/piece-matches';
import { AppRoute } from '/@/renderer/router/routes';
import { useAuthStore, useCurrentServerId } from '/@/renderer/store';
import { typeset } from '/@/renderer/utils/typeset';
import { Icon } from '/@/shared/components/icon/icon';
import { Modal } from '/@/shared/components/modal/modal';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { toast } from '/@/shared/components/toast/toast';
import { useDebouncedValue } from '/@/shared/hooks/use-debounced-value';
import { useDisclosure } from '/@/shared/hooks/use-disclosure';
import { Album, AlbumArtist, Genre, LibraryItem, Song } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

interface CommandPaletteProps {
    modalProps: (typeof useDisclosure)['arguments'];
}

// Minimal serializable shape; `item` only exists on live search results
interface Hit {
    albumId?: string;
    id: string;
    imageId: null | string;
    imageUrl: null | string;
    // A piece that the library doesn't have
    isMissing?: boolean;
    item?: Album | AlbumArtist | Genre | Song;
    itemType: HitType;
    name: string;
    subtitle: string;
}

type HitType =
    | LibraryItem.ALBUM
    | LibraryItem.ALBUM_ARTIST
    | LibraryItem.GENRE
    | LibraryItem.SONG
    | typeof PIECE;

const PIECE = 'piece';

const NO_HITS: Hit[] = [];
const RECENT_LIMIT = 6;
const TYPE_ORDER: HitType[] = [
    LibraryItem.ALBUM_ARTIST,
    LibraryItem.GENRE,
    PIECE,
    LibraryItem.ALBUM,
    LibraryItem.SONG,
];
const TYPE_LABEL = {
    [LibraryItem.ALBUM]: 'entity.album',
    [LibraryItem.ALBUM_ARTIST]: 'entity.artist',
    [LibraryItem.GENRE]: 'entity.genre',
    [LibraryItem.SONG]: 'entity.song',
    [PIECE]: 'entity.piece',
} as const;

// All the way out of the window: its own height, the 8vh gap above it and its shadow
const SLIDE_FROM_TOP = {
    duration: 400,
    timingFunction: 'cubic-bezier(0.83, 0, 0.17, 1)', // easeInOutQuint
    transition: {
        in: { transform: 'translateY(0)' },
        out: { transform: 'translateY(calc(-100% - 8vh - 120px))' },
        transitionProperty: 'transform',
    },
};

const recentKey = (serverId: string) => `feishin-search-recent-${serverId}`;

const isHit = (v: null | Partial<Hit>): v is Hit =>
    typeof v?.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.subtitle === 'string' &&
    TYPE_ORDER.some((type) => type === v.itemType);

const sameHit = (a: Hit, b: Hit) => a.itemType === b.itemType && a.id === b.id;

const readRecent = (serverId: string): Hit[] => {
    try {
        const parsed = JSON.parse(localStorage.getItem(recentKey(serverId)) || '[]');
        if (!Array.isArray(parsed)) return [];
        const unique: Hit[] = [];
        for (const entry of parsed) {
            if (isHit(entry) && !unique.some((u) => sameHit(u, entry))) unique.push(entry);
        }
        return unique.slice(0, RECENT_LIMIT);
    } catch {
        return [];
    }
};

const writeRecent = (serverId: string, hits: Hit[]) => {
    try {
        localStorage.setItem(recentKey(serverId), JSON.stringify(hits));
    } catch {
        // storage unavailable; recents are a convenience
    }
};

const GenreArt = ({ counts, genre }: { counts: GenreCounts; genre: string }) => {
    const path = getGenrePath(genre, counts);
    return (
        <div
            className={`${styles.art} ${styles.genre}`}
            style={{ '--tone': getTone(path, path.length - 1) } as CSSProperties}
        >
            <GenreIcon path={path} size={34} />
        </div>
    );
};

export const CommandPalette = ({ modalProps }: CommandPaletteProps) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const serverId = useCurrentServerId();
    const { addToQueueByData } = usePlayer();
    const reducedMotion = useReducedMotion();
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const recentSongReqRef = useRef(0);
    const listId = useId();
    const [query, setQuery] = useState('');
    const trimmed = query.trim();
    const [debounced] = useDebouncedValue(trimmed, 220);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [recent, setRecent] = useState<Hit[]>([]);

    useEffect(() => {
        if (!modalProps.opened) return;
        setSelectedIndex(0);
        if (serverId) setRecent(readRecent(serverId));
    }, [modalProps.opened, serverId]);

    const { data, isError, isFetching } = useQuery({
        ...searchQueries.search({
            query: {
                albumArtistLimit: ARTIST_LIMIT,
                albumArtistStartIndex: 0,
                albumLimit: 10,
                albumStartIndex: 0,
                query: debounced,
                songLimit: 10,
                songStartIndex: 0,
            },
            serverId,
        }),
        enabled: Boolean(serverId && debounced),
        retry: 1,
    });

    // Null if the server knows nothing about classical music
    const { data: classical, isLoading: loadingPieces } = useQuery({
        ...classicalQueries.search(serverId, { limit: PIECE_LIMIT, query: debounced ?? '' }),
        enabled: Boolean(serverId && debounced),
        retry: false,
        throwOnError: false,
    });

    // Share the unfiltered Artists grid query across searches.
    const searchAliases = Boolean(serverId && modalProps.opened && debounced);
    const { data: library, isLoading: loadingArtists } = useQuery({
        ...artistsQueries.albumArtistList({
            query: { ...artistPageQuery('name', 0), limit: undefined },
            serverId,
        }),
        enabled: searchAliases,
        retry: false,
        staleTime: 30 * 60_000,
        subscribed: searchAliases,
        throwOnError: false,
    });

    // Before anything is typed, so that they are there with the first results
    const { data: genres, isLoading: loadingGenres } = useQuery({
        ...genresQueries.all(serverId),
        enabled: Boolean(serverId && modalProps.opened),
        retry: false,
        throwOnError: false,
    });
    const genreCounts = useMemo(
        () => new Map(genres?.items.map(({ albumCount, id }) => [id, albumCount ?? 0])),
        [genres],
    );

    const results = useMemo<Hit[]>(() => {
        if (!debounced || (!data && !isError)) return [];
        const q = debounced.toLowerCase();
        const artists = data?.albumArtists ?? [];
        const matches = library ? artistMatches(artists, library.items, q) : artists;
        const hits = [
            ...matches.map((a) => ({
                id: a.id,
                imageId: a.imageId,
                imageUrl: a.imageUrl,
                item: a,
                itemType: LibraryItem.ALBUM_ARTIST as const,
                name: a.name,
                subtitle:
                    a.albumCount != null ? t('entity.albumWithCount', { count: a.albumCount }) : '',
            })),
            ...genreMatches(genres?.items ?? [], q).map((g) => ({
                id: g.id,
                imageId: null,
                imageUrl: null,
                item: g,
                itemType: LibraryItem.GENRE as const,
                name: g.name,
                subtitle:
                    g.albumCount != null ? t('entity.albumWithCount', { count: g.albumCount }) : '',
            })),
            ...(classical?.pieces ?? []).map((piece) => {
                const { quoted, title } = getPieceTitle(piece);
                const { composerId, id, recordingCount: count } = piece;
                const composer = classical?.composers.find((c) => c.id === composerId);
                return {
                    id,
                    imageId: null,
                    imageUrl: null,
                    isMissing: !count,
                    itemType: PIECE as typeof PIECE,
                    name: typeset(quoted ? `${title} "${quoted}"` : title),
                    piece,
                    subtitle: [
                        composer?.name,
                        getOpus(piece),
                        count
                            ? t('page.classical.versionWithCount', { count })
                            : t('page.classical.notHere'),
                    ]
                        .filter(Boolean)
                        .join(', '),
                };
            }),
            ...(data?.albums ?? []).map((a) => ({
                id: a.id,
                imageId: a.imageId,
                imageUrl: a.imageUrl,
                item: a,
                itemType: LibraryItem.ALBUM as const,
                name: a.name,
                subtitle: a.albumArtistName,
            })),
            ...(data?.songs ?? []).map((s) => ({
                albumId: s.albumId,
                id: s.id,
                imageId: s.imageId,
                imageUrl: s.imageUrl,
                item: s,
                itemType: LibraryItem.SONG as const,
                name: s.name,
                subtitle: s.artistName,
            })),
        ];
        const rank = (hit: (typeof hits)[number]) => {
            if (hit.itemType === PIECE) return pieceRank(hit.piece, q);
            return hit.itemType === LibraryItem.GENRE
                ? genreRank(hit.item, q)
                : nameRank(hit.item, q);
        };
        return hits.sort(
            (a, b) =>
                rank(a) - rank(b) ||
                TYPE_ORDER.indexOf(a.itemType) - TYPE_ORDER.indexOf(b.itemType),
        );
    }, [classical, data, debounced, genres, isError, library, t]);

    const showRecent = !trimmed;
    // Hide the previous query's hits until the new one settles so Enter can't pick them
    const waiting =
        !showRecent &&
        (trimmed !== debounced ||
            (isFetching && !data) ||
            // Or they push the others down a moment later
            loadingPieces ||
            ((loadingArtists || loadingGenres) && !results.length));
    const items = showRecent ? recent : waiting ? NO_HITS : results;

    // Not when only a favorite or rating of a hit changes
    const itemsKey = items.map((hit) => `${hit.itemType}-${hit.id}`).join();
    useEffect(() => {
        setSelectedIndex(0);
        if (listRef.current) listRef.current.scrollTop = 0;
    }, [itemsKey]);

    useEffect(() => {
        listRef.current
            ?.querySelector('[aria-selected="true"]')
            ?.scrollIntoView({ block: 'nearest' });
    }, [selectedIndex]);

    const close = modalProps.handlers.close;

    const saveRecent = (next: Hit[]) => {
        if (serverId) writeRecent(serverId, next);
        setRecent(next);
    };

    const activate = async (hit: Hit) => {
        const clickedAt = performance.now();
        close();
        const { albumId, id, imageId, imageUrl, isMissing, itemType, name, subtitle } = hit;
        const stored = { albumId, id, imageId, imageUrl, isMissing, itemType, name, subtitle };
        const next = [stored, ...recent.filter((r) => !sameHit(r, hit))].slice(0, RECENT_LIMIT);
        saveRecent(next);

        if (hit.itemType === LibraryItem.ALBUM_ARTIST) {
            navigate(
                generatePath(AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, { albumArtistId: hit.id }),
                {
                    state: hit.item ? { item: hit.item } : undefined,
                },
            );
        } else if (hit.itemType === LibraryItem.ALBUM) {
            navigate(generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId: hit.id }), {
                state: hit.item ? { item: hit.item } : undefined,
            });
        } else if (hit.itemType === LibraryItem.GENRE) {
            navigate(generatePath(AppRoute.LIBRARY_GENRES_DETAIL, { genreId: hit.id }));
        } else if (hit.itemType === PIECE) {
            navigate(piecePath(hit.id));
        } else {
            const reqId = ++recentSongReqRef.current;
            // addToQueueByFetch has no SONG case, so recent songs are fetched by id
            let song = hit.item as null | Song | undefined;
            if (!song) {
                try {
                    song = await api.controller.getSongDetail({
                        apiClientProps: { serverId },
                        query: { id: hit.id },
                    });
                } catch {
                    song = null;
                }
                if (useAuthStore.getState().currentServer?.id !== serverId) return;
                if (!song) {
                    toast.error({ message: t('error.genericError') });
                    saveRecent(readRecent(serverId).filter((r) => !sameHit(r, hit)));
                    return;
                }
                if (recentSongReqRef.current !== reqId) return;
            }
            addToQueueByData([song], Play.NOW, undefined, undefined, undefined, clickedAt);
        }
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            if (items.length) setSelectedIndex((i) => (i + step + items.length) % items.length);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const hit = items[selectedIndex];
            if (hit) activate(hit);
        }
    };

    return (
        <Modal
            {...modalProps}
            attributes={{ content: { 'aria-label': t('common.search') } }}
            classNames={{
                body: styles.body,
                content: styles.content,
                inner: styles.inner,
                root: styles.root,
            }}
            onExitTransitionEnd={() => setQuery('')}
            transitionProps={reducedMotion ? undefined : SLIDE_FROM_TOP}
            withCloseButton={false}
        >
            <div className={styles.query}>
                <Icon icon="search" size={22} />
                <input
                    aria-activedescendant={
                        items[selectedIndex] ? `${listId}-${selectedIndex}` : undefined
                    }
                    aria-autocomplete="list"
                    aria-controls={listId}
                    aria-expanded={items.length > 0}
                    aria-label={t('common.search')}
                    className={styles.input}
                    data-autofocus
                    onChange={(e) => setQuery(e.currentTarget.value)}
                    onKeyDown={onKeyDown}
                    placeholder={t('page.globalSearch.placeholder')}
                    ref={inputRef}
                    role="combobox"
                    type="search"
                    value={query}
                />
                {query ? (
                    <button
                        aria-label={t('common.clear')}
                        className={styles.iconButton}
                        onClick={() => {
                            setQuery('');
                            inputRef.current?.focus();
                        }}
                        type="button"
                    >
                        <Icon icon="x" size={20} />
                    </button>
                ) : (
                    <button
                        aria-label={t('common.close')}
                        className={styles.iconButton}
                        onClick={close}
                        type="button"
                    >
                        <Icon icon="x" size={20} />
                    </button>
                )}
            </div>
            <div className={styles.hits} ref={listRef}>
                {showRecent && (
                    <div className={styles.kicker}>
                        <span>{t('page.globalSearch.recent')}</span>
                        {recent.length > 0 && (
                            <button
                                className={styles.kickerButton}
                                onClick={() => saveRecent([])}
                                type="button"
                            >
                                {t('common.clear')}
                            </button>
                        )}
                    </div>
                )}
                {showRecent && recent.length === 0 && (
                    <div className={styles.missing}>{t('page.globalSearch.noRecent')}</div>
                )}
                {waiting && <Spinner container />}
                {!showRecent && !waiting && !results.length && (
                    <div className={styles.missing}>
                        {t(isError ? 'error.genericError' : 'page.globalSearch.noResults')}
                    </div>
                )}
                <div aria-label={t('common.search')} id={listId} role="listbox">
                    {items.map((hit, index) => (
                        <div
                            aria-selected={index === selectedIndex}
                            className={styles.hit}
                            data-missing={hit.isMissing || undefined}
                            id={`${listId}-${index}`}
                            key={`${hit.itemType}-${hit.id}`}
                            onClick={() => activate(hit)}
                            onContextMenu={(event) => {
                                if (!hit.item) return;
                                event.preventDefault();
                                ContextMenuController.call({
                                    cmd: {
                                        items: [hit.item],
                                        type: hit.itemType,
                                    } as ContextMenuCommand,
                                    event,
                                });
                            }}
                            onMouseMove={() => setSelectedIndex(index)}
                            role="option"
                        >
                            {hit.itemType === LibraryItem.GENRE ? (
                                <GenreArt counts={genreCounts} genre={hit.id} />
                            ) : hit.itemType === PIECE ? (
                                <div className={`${styles.art} ${styles.sheet}`}>
                                    <Icon icon="track" size={22} />
                                </div>
                            ) : (
                                <div
                                    className={
                                        hit.itemType === LibraryItem.ALBUM_ARTIST
                                            ? `${styles.art} ${styles.round}`
                                            : styles.art
                                    }
                                >
                                    <ItemImage
                                        enableDebounce={false}
                                        enableViewport={false}
                                        height={48}
                                        id={hit.imageId}
                                        itemType={hit.itemType}
                                        src={hit.imageUrl}
                                        type="table"
                                        width={48}
                                    />
                                </div>
                            )}
                            <div className={styles.text}>
                                <span className={styles.title}>{hit.name}</span>
                                {hit.subtitle && (
                                    <span className={styles.subtitle}>{hit.subtitle}</span>
                                )}
                            </div>
                            <span className={styles.type}>
                                {t(TYPE_LABEL[hit.itemType], { count: 1 })}
                            </span>
                        </div>
                    ))}
                </div>
            </div>
        </Modal>
    );
};
