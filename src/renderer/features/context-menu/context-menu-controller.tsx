import { type ComponentType, createElement } from 'react';
import { createCallable } from 'react-call';

import { createLazyLoader, useLazyValue } from '/@/renderer/utils/lazy-loader';
import {
    Album,
    AlbumArtist,
    Artist,
    Folder,
    Genre,
    LibraryItem,
    Playlist,
    QueueSong,
    Song,
} from '/@/shared/types/domain-types';

type ContextMenuViewProps = {
    clientX: number;
    clientY: number;
    cmd: ContextMenuCommand;
    onClose: () => void;
};

const contextMenuViewLoader = createLazyLoader<ComponentType<ContextMenuViewProps>>(() =>
    import('/@/renderer/features/context-menu/context-menu-view').then(
        (module) => module.ContextMenuView,
    ),
);

export const preloadContextMenuView = (): Promise<ComponentType<ContextMenuViewProps>> =>
    contextMenuViewLoader.load();

interface ContextMenuControllerProps {
    cmd: ContextMenuCommand;
    event: React.MouseEvent<unknown>;
}

export const ContextMenuController = createCallable<ContextMenuControllerProps, void>(
    ({ call, cmd, event }) => {
        const clientX = event.clientX;
        const clientY = event.clientY;
        const View = useLazyValue(contextMenuViewLoader, {
            enabled: true,
            label: 'context menu',
        });

        if (!View) {
            return null;
        }

        return createElement(View, { clientX, clientY, cmd, onClose: () => call.end() });
    },
);

export type ContextMenuCommand =
    | AlbumArtistContextMenuProps
    | AlbumContextMenuProps
    | ArtistContextMenuProps
    | FolderContextMenuProps
    | GenreContextMenuProps
    | PlaylistContextMenuProps
    | PlaylistSongContextMenuProps
    | QueueSongContextMenuProps
    | SongContextMenuProps;

type AlbumArtistContextMenuProps = {
    items: AlbumArtist[];
    type: LibraryItem.ALBUM_ARTIST;
};

type AlbumContextMenuProps = {
    items: Album[];
    type: LibraryItem.ALBUM;
};

type ArtistContextMenuProps = {
    items: Artist[];
    type: LibraryItem.ARTIST;
};

type FolderContextMenuProps = {
    items: Folder[];
    type: LibraryItem.FOLDER;
};

type GenreContextMenuProps = {
    items: Genre[];
    type: LibraryItem.GENRE;
};

type PlaylistContextMenuProps = {
    items: Playlist[];
    type: LibraryItem.PLAYLIST;
};

type PlaylistSongContextMenuProps = {
    items: Song[];
    type: LibraryItem.PLAYLIST_SONG;
};

type QueueSongContextMenuProps = {
    items: QueueSong[];
    type: LibraryItem.QUEUE_SONG;
};

type SongContextMenuProps = {
    items: Song[];
    type: LibraryItem.SONG;
};
