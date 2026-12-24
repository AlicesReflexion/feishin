import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router';

import { useItemImageUrl } from '/@/renderer/components/item-image/item-image';
import { PageHeader } from '/@/renderer/components/page-header/page-header';
import { useListContext } from '/@/renderer/context/list-context';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { playlistsQueries } from '/@/renderer/features/playlists/api/playlists-api';
import { PlaylistDetailSongListHeaderFilters } from '/@/renderer/features/playlists/components/playlist-detail-song-list-header-filters';
import { FilterBar } from '/@/renderer/features/shared/components/filter-bar';
import {
    LibraryHeader,
    LibraryHeaderMenu,
} from '/@/renderer/features/shared/components/library-header';
import { LibraryHeaderBar } from '/@/renderer/features/shared/components/library-header-bar';
import { ListSearchInput } from '/@/renderer/features/shared/components/list-search-input';
import { getPlaylistLeafName } from '/@/renderer/features/sidebar/components/playlist-folder-tree';
import { usePageHistory } from '/@/renderer/router/page-history';
import { AppRoute } from '/@/renderer/router/routes';
import {
    useCurrentServer,
    useSidebarPlaylistFolders,
    useSidebarPlaylistFolderSeparator,
} from '/@/renderer/store';
import { formatDurationString } from '/@/renderer/utils';
import { replaceURLWithHTMLLinks } from '/@/renderer/utils/linkify';
import { Spoiler } from '/@/shared/components/spoiler/spoiler';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { useLocalStorage } from '/@/shared/hooks/use-local-storage';
import { LibraryItem, Playlist, Song } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

export const PlaylistDetailSongListHeader = () => {
    const { playlistId } = useParams() as { playlistId: string };
    const { itemCount, listData } = useListContext();
    const server = useCurrentServer();
    const location = useLocation();
    // Searching replaces the URL and drops its state, so keep the item we arrived with
    const [initialItem] = useState<Playlist | undefined>(() => {
        const item = location.state?.item;
        return item?.id === playlistId && item._serverId === server?.id ? item : undefined;
    });

    const detailQuery = useQuery({
        ...playlistsQueries.detail({ query: { id: playlistId }, serverId: server?.id }),
        placeholderData: initialItem,
    });
    // Keep the navigation item if the details fail to load
    const playlist = detailQuery.data ?? initialItem;
    // The list reports its count once the tracks have loaded
    const isLoading = itemCount === undefined;
    usePageHistory(playlist?.name);

    const playlistDuration = playlist?.duration;
    const playlistDescription = playlist?.description?.trim();
    const foldersEnabled = useSidebarPlaylistFolders();
    const folderSeparator = useSidebarPlaylistFolderSeparator();
    const playlistDisplayName = useMemo(() => {
        const name = playlist?.name;
        if (!name) return '';
        if (!foldersEnabled) return name;
        return getPlaylistLeafName(name, folderSeparator);
    }, [playlist?.name, folderSeparator, foldersEnabled]);

    const [collapsed] = useLocalStorage<boolean>({
        defaultValue: false,
        key: 'playlist-header-collapsed',
    });

    const player = usePlayer();

    const handlePlay = (type?: Play) => {
        player.addToQueueByData(listData as Song[], type || Play.NOW);
    };

    const imageUrl = useItemImageUrl({
        id: playlist?.imageId || undefined,
        itemType: LibraryItem.PLAYLIST,
        type: 'header',
    });

    return (
        <Stack gap={0}>
            {collapsed ? (
                <PageHeader>
                    <LibraryHeaderBar ignoreMaxWidth>
                        <LibraryHeaderBar.PlayButton
                            disabled={isLoading}
                            itemType={LibraryItem.PLAYLIST}
                            songs={listData as Song[]}
                        />
                        <LibraryHeaderBar.Title>{playlistDisplayName}</LibraryHeaderBar.Title>
                        {!!playlistDuration && (
                            <LibraryHeaderBar.Badge>
                                {formatDurationString(playlistDuration)}
                            </LibraryHeaderBar.Badge>
                        )}
                        <LibraryHeaderBar.Badge isLoading={isLoading}>
                            {itemCount}
                        </LibraryHeaderBar.Badge>
                    </LibraryHeaderBar>
                    <ListSearchInput />
                </PageHeader>
            ) : (
                <LibraryHeader
                    compact
                    imageUrl={imageUrl}
                    item={{
                        blurHash: playlist?.blurHash,
                        dominantColor: playlist?.dominantColor,
                        imageId: playlist?.imageId,
                        imageUrl: playlist?.imageUrl,
                        route: AppRoute.PLAYLISTS,
                        thumbHash: playlist?.thumbHash,
                        type: LibraryItem.PLAYLIST,
                    }}
                    title={playlistDisplayName}
                    topRight={<ListSearchInput />}
                >
                    <Stack gap="md" w="100%">
                        {playlistDescription ? (
                            <Spoiler
                                hideLabel={<></>}
                                maxHeight={24}
                                showLabel={<></>}
                                style={{ marginBottom: 0 }}
                            >
                                <Text
                                    ff="var(--theme-font-body)"
                                    lh="24px"
                                    size="lg"
                                    style={{
                                        maxWidth: '100%',
                                        whiteSpace: 'pre-wrap',
                                        wordBreak: 'break-word',
                                    }}
                                >
                                    {replaceURLWithHTMLLinks(playlistDescription)}
                                </Text>
                            </Spoiler>
                        ) : null}
                        <LibraryHeaderMenu
                            isPlayDisabled={isLoading}
                            onPlay={(type) => handlePlay(type)}
                            onShuffle={() => handlePlay(Play.SHUFFLE)}
                        />
                    </Stack>
                </LibraryHeader>
            )}
            <FilterBar>
                <PlaylistDetailSongListHeaderFilters
                    // Its menu can edit the playlist, so it needs current details
                    playlist={detailQuery.isPlaceholderData ? undefined : detailQuery.data}
                />
            </FilterBar>
        </Stack>
    );
};
