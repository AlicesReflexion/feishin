import type { ContextMenuCommand } from '/@/renderer/features/context-menu/context-menu-controller';

import { useEffect, useRef } from 'react';

import { AlbumArtistContextMenu } from '/@/renderer/features/context-menu/menus/album-artist-context-menu';
import { AlbumContextMenu } from '/@/renderer/features/context-menu/menus/album-context-menu';
import { ArtistContextMenu } from '/@/renderer/features/context-menu/menus/artist-context-menu';
import { FolderContextMenu } from '/@/renderer/features/context-menu/menus/folder-context-menu';
import { GenreContextMenu } from '/@/renderer/features/context-menu/menus/genre-context-menu';
import { PlaylistContextMenu } from '/@/renderer/features/context-menu/menus/playlist-context-menu';
import { PlaylistSongContextMenu } from '/@/renderer/features/context-menu/menus/playlist-song-context-menu';
import { QueueContextMenu } from '/@/renderer/features/context-menu/menus/queue-context-menu';
import { SongContextMenu } from '/@/renderer/features/context-menu/menus/song-context-menu';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { LibraryItem } from '/@/shared/types/domain-types';

interface ContextMenuViewProps {
    clientX: number;
    clientY: number;
    cmd: ContextMenuCommand;
    onClose: () => void;
}

export const ContextMenuView = ({ clientX, clientY, cmd, onClose }: ContextMenuViewProps) => {
    const triggerRef = useRef<HTMLDivElement>(null);
    const isExecuted = useRef<boolean>(false);

    useEffect(() => {
        if (isExecuted.current || !triggerRef.current) {
            return;
        }

        isExecuted.current = true;
        triggerRef.current.dispatchEvent(
            new MouseEvent('contextmenu', {
                bubbles: true,
                clientX,
                clientY,
            }),
        );
    }, [clientX, clientY]);

    return (
        <ContextMenu onClose={onClose}>
            <ContextMenu.Target>
                <div
                    ref={triggerRef}
                    style={{
                        height: 0,
                        left: 0,
                        pointerEvents: 'none',
                        position: 'absolute',
                        top: 0,
                        userSelect: 'none',
                        width: 0,
                    }}
                />
            </ContextMenu.Target>
            {cmd.type === LibraryItem.QUEUE_SONG && <QueueContextMenu {...cmd} />}
            {cmd.type === LibraryItem.ALBUM && <AlbumContextMenu {...cmd} />}
            {cmd.type === LibraryItem.ALBUM_ARTIST && <AlbumArtistContextMenu {...cmd} />}
            {cmd.type === LibraryItem.ARTIST && <ArtistContextMenu {...cmd} />}
            {cmd.type === LibraryItem.FOLDER && <FolderContextMenu {...cmd} />}
            {cmd.type === LibraryItem.GENRE && <GenreContextMenu {...cmd} />}
            {cmd.type === LibraryItem.PLAYLIST && <PlaylistContextMenu {...cmd} />}
            {cmd.type === LibraryItem.PLAYLIST_SONG && <PlaylistSongContextMenu {...cmd} />}
            {cmd.type === LibraryItem.SONG && <SongContextMenu {...cmd} />}
        </ContextMenu>
    );
};
