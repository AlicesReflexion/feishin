import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Suspense, useCallback, useEffect, useMemo } from 'react';

import { useItemListColumnReorder } from '/@/renderer/components/item-list/helpers/use-item-list-column-reorder';
import { useItemListColumnResize } from '/@/renderer/components/item-list/helpers/use-item-list-column-resize';
import { useItemListScrollPersist } from '/@/renderer/components/item-list/helpers/use-item-list-scroll-persist';
import { ItemTableList } from '/@/renderer/components/item-list/item-table-list/item-table-list';
import { ItemTableListColumn } from '/@/renderer/components/item-list/item-table-list/item-table-list-column';
import { DefaultItemControlProps } from '/@/renderer/components/item-list/types';
import { useListContext } from '/@/renderer/context/list-context';
import { folderQueries } from '/@/renderer/features/folders/api/folder-api';
import { FolderTreeBrowser } from '/@/renderer/features/folders/components/folder-tree-browser';
import { useFolderListFilters } from '/@/renderer/features/folders/hooks/use-folder-list-filters';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { ListWithSidebarContainer } from '/@/renderer/features/shared/components/list-with-sidebar-container';
import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import {
    useCurrentServer,
    useCurrentServerId,
    useListSettings,
    usePlayerSong,
} from '/@/renderer/store';
import { downloadAlbumFile } from '/@/renderer/utils/download-url';
import { logger } from '/@/renderer/utils/logger';
import { hasFeature } from '/@/shared/api/utils';
import { getFileExtension } from '/@/shared/components/icon/file-type-icons';
import { Spinner } from '/@/shared/components/spinner/spinner';
import {
    AlbumFile,
    AlbumFileEntry,
    Folder,
    LibraryItem,
    Song,
    SongListSort,
    SortOrder,
} from '/@/shared/types/domain-types';
import { ServerFeature } from '/@/shared/types/features-types';
import { ItemListKey, ListDisplayType, Play } from '/@/shared/types/types';

export const FolderListContent = () => {
    return (
        <Suspense fallback={<Spinner container />}>
            <FolderListInnerContent />
        </Suspense>
    );
};

export const FolderListInnerContent = () => {
    const serverId = useCurrentServerId();
    const queryClient = useQueryClient();
    const { currentFolderId, query } = useFolderListFilters();

    const getFolderQueryOptions = useCallback(
        (folderId: string) => {
            return folderQueries.folder({
                query: {
                    id: folderId,
                    searchTerm: query[FILTER_KEYS.SHARED.SEARCH_TERM] as string | undefined,
                    sortBy:
                        (query[FILTER_KEYS.SHARED.SORT_BY] as SongListSort) || SongListSort.NAME,
                    sortOrder: (query[FILTER_KEYS.SHARED.SORT_ORDER] as SortOrder) || SortOrder.ASC,
                },
                serverId,
            });
        },
        [serverId, query],
    );

    const rootFolderQuery = useQuery({
        ...getFolderQueryOptions('0'),
        staleTime: 1000 * 60 * 5,
    });

    const currentFolderQuery = useSuspenseQuery({
        ...getFolderQueryOptions(currentFolderId),
        staleTime: 1000 * 60,
    });

    const fetchFolder = useCallback(
        async (folderId: string) => {
            const queryOptions = getFolderQueryOptions(folderId);
            return queryClient.fetchQuery({
                ...queryOptions,
                staleTime: 1000 * 60 * 5,
            });
        },
        [getFolderQueryOptions, queryClient],
    );

    return (
        <>
            <ListWithSidebarContainer.SidebarPortal>
                <FolderTreeBrowser fetchFolder={fetchFolder} rootFolderQuery={rootFolderQuery} />
            </ListWithSidebarContainer.SidebarPortal>
            <FolderListView folderQuery={currentFolderQuery} />
        </>
    );
};

// Song-shaped row for an album supplementary file. Only album title, genres and year are
// borrowed from a sibling song; artist, date and library fields stay blank
const toAlbumFile = (file: AlbumFileEntry, song: Song): AlbumFile => ({
    _itemType: LibraryItem.ALBUM_FILE,
    _serverId: song._serverId,
    _serverType: song._serverType,
    album: song.album,
    albumArtistName: '',
    albumArtists: [],
    albumId: song.albumId,
    artistName: getFileExtension(file.name).toUpperCase(),
    artists: [],
    bitDepth: null,
    bitRate: 0,
    blurHash: null,
    bpm: null,
    channels: null,
    codec: null,
    comment: null,
    compilation: null,
    container: null,
    createdAt: song.createdAt,
    date: null,
    discNumber: 0,
    discSubtitle: null,
    duration: 0,
    explicitStatus: null,
    folderId: song.folderId,
    gain: null,
    genres: song.genres,
    id: `albumFile-${file.token}`,
    imageId: null,
    imageUrl: null,
    lastPlayedAt: null,
    libraryId: song.libraryId,
    libraryName: null,
    lyrics: null,
    mbzAlbumId: null,
    mbzAlbumType: null,
    mbzRecordingId: null,
    mbzReleaseGroupId: null,
    mbzTrackId: null,
    missing: null,
    name: file.name,
    originalDate: null,
    originalYear: null,
    participants: null,
    path: null,
    peak: null,
    playCount: 0,
    releaseDate: null,
    releaseYear: song.releaseYear,
    sampleRate: null,
    size: file.size,
    sortName: file.name,
    tags: null,
    thumbHash: null,
    token: file.token,
    trackNumber: null,
    trackSubtitle: null,
    updatedAt: song.updatedAt,
    userFavorite: false,
    userRating: null,
    year: song.year,
});

// Smallest id wins so the borrowed metadata does not change with the user's sort order
const pickSourceSong = (songs: Song[] | undefined): Song | undefined => {
    if (!songs?.length) return undefined;
    return songs.reduce((min, song) => (song.id < min.id ? song : min));
};

interface FolderListViewProps {
    folderQuery: ReturnType<typeof useSuspenseQuery<Folder>>;
}

export const FolderListView = ({ folderQuery }: FolderListViewProps) => {
    const { table } = useListSettings(ItemListKey.SONG);
    const display = ListDisplayType.TABLE;
    const { setItemCount } = useListContext();
    const { currentFolderId, navigateToFolder, query } = useFolderListFilters();
    const serverId = useCurrentServerId();
    const server = useCurrentServer();

    const { handleOnScrollEnd, scrollOffset } = useItemListScrollPersist({
        enabled: true,
    });

    const { handleColumnReordered } = useItemListColumnReorder({
        itemListKey: ItemListKey.SONG,
    });

    const { handleColumnResized } = useItemListColumnResize({
        itemListKey: ItemListKey.SONG,
    });

    const isAlbumFilesSupported =
        hasFeature(server, ServerFeature.ALBUM_FILES) && currentFolderId !== '0';

    const searchTerm = (query[FILTER_KEYS.SHARED.SEARCH_TERM] as string | undefined)?.toLowerCase();

    // A search filters the displayed songs, so album file eligibility and borrowed metadata
    // come from the unsearched folder instead. Without a search no extra request is made
    const unfilteredFolderQuery = useQuery({
        ...folderQueries.folder({
            query: { id: currentFolderId, sortBy: SongListSort.NAME, sortOrder: SortOrder.ASC },
            serverId,
        }),
        enabled: isAlbumFilesSupported && Boolean(searchTerm),
        staleTime: 1000 * 60,
    });

    const sourceSong = useMemo(() => {
        if (!isAlbumFilesSupported) return undefined;

        const songs =
            (searchTerm && unfilteredFolderQuery.data?.children?.songs) ||
            folderQuery.data?.children?.songs;

        return pickSourceSong(songs);
    }, [
        folderQuery.data?.children?.songs,
        isAlbumFilesSupported,
        searchTerm,
        unfilteredFolderQuery.data?.children?.songs,
    ]);

    const albumFilesQuery = useQuery({
        ...folderQueries.albumFiles({ query: { id: currentFolderId }, serverId }),
        enabled: isAlbumFilesSupported && !!sourceSong,
    });

    useEffect(() => {
        if (albumFilesQuery.error) {
            logger.warn('Failed to fetch album files', {
                error: albumFilesQuery.error,
                folderId: currentFolderId,
            });
        }
    }, [albumFilesQuery.error, currentFolderId]);

    const allItems = useMemo(() => {
        if (!folderQuery.data?.children) {
            return [];
        }

        const { folders = [], songs = [] } = folderQuery.data.children;

        // Files come after the (server sorted) folders and songs under any sort order
        const files =
            isAlbumFilesSupported && sourceSong && albumFilesQuery.data
                ? albumFilesQuery.data
                      .filter((file) => !searchTerm || file.name.toLowerCase().includes(searchTerm))
                      .map((file) => toAlbumFile(file, sourceSong))
                : [];

        return [...folders, ...songs, ...files];
    }, [albumFilesQuery.data, folderQuery.data, isAlbumFilesSupported, searchTerm, sourceSong]);

    useEffect(() => {
        setItemCount?.(allItems.length);
    }, [allItems.length, setItemCount]);

    const player = usePlayer();

    const overrideControls = useMemo(() => {
        return {
            onDoubleClick: ({ internalState, item, meta }: DefaultItemControlProps) => {
                if (!item) {
                    return;
                }

                if ((item as unknown as Folder)._itemType === LibraryItem.FOLDER) {
                    const folder = item as unknown as Folder;
                    return navigateToFolder(folder.id, folder.name);
                }

                if ((item as unknown as AlbumFile)._itemType === LibraryItem.ALBUM_FILE) {
                    const file = item as unknown as AlbumFile;
                    return downloadAlbumFile(file._serverId, file.token);
                }

                const playType = (meta?.playType as Play) || Play.NOW;

                const data = internalState?.getData();
                if (!data) {
                    return;
                }

                const validSongs = data.filter((d): d is Song => {
                    return (
                        (d as unknown as { _itemType: LibraryItem })._itemType === LibraryItem.SONG
                    );
                }) as Song[];

                if (validSongs.length === 0) {
                    return;
                }

                player.addToQueueByData(validSongs, playType, item.id);
            },
        };
    }, [navigateToFolder, player]);

    const currentSong = usePlayerSong();

    switch (display) {
        // case ListDisplayType.GRID: {
        //     return (
        //         <ItemGridList
        //             data={allItems}
        //             gap={grid.itemGap}
        //             initialTop={{
        //                 to: scrollOffset ?? 0,
        //                 type: 'offset',
        //             }}
        //             itemsPerRow={grid.itemsPerRowEnabled ? grid.itemsPerRow : undefined}
        //             itemType={LibraryItem.FOLDER}
        //             onScrollEnd={handleOnScrollEnd}
        //             overrideControls={overrideControls}
        //         />
        //     );
        // }
        case ListDisplayType.TABLE: {
            return (
                <ItemTableList
                    activeRowId={currentSong?.id}
                    autoFitColumns={table.autoFitColumns}
                    CellComponent={ItemTableListColumn}
                    columns={table.columns}
                    data={allItems}
                    enableAlternateRowColors={table.enableAlternateRowColors}
                    enableDrag={true}
                    enableExpansion={false}
                    enableHeader={table.enableHeader}
                    enableHorizontalBorders={table.enableHorizontalBorders}
                    enableRowHoverHighlight={table.enableRowHoverHighlight}
                    enableVerticalBorders={table.enableVerticalBorders}
                    initialTop={{
                        to: scrollOffset ?? 0,
                        type: 'offset',
                    }}
                    itemType={LibraryItem.FOLDER}
                    key={`folder-${serverId}-${currentFolderId}`}
                    onColumnReordered={handleColumnReordered}
                    onColumnResized={handleColumnResized}
                    onScrollEnd={handleOnScrollEnd}
                    overrideControls={overrideControls}
                    size={table.size}
                />
            );
        }
        default:
            return null;
    }
};
