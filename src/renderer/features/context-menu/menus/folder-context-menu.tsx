import { useMemo } from 'react';

import { AddToPlaylistAction } from '/@/renderer/features/context-menu/actions/add-to-playlist-action';
import { DownloadAction } from '/@/renderer/features/context-menu/actions/download-action';
import { PlayAction } from '/@/renderer/features/context-menu/actions/play-action';
import { useItemBand } from '/@/renderer/features/context-menu/hooks/use-item-band';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { Folder, LibraryItem } from '/@/shared/types/domain-types';

interface FolderContextMenuProps {
    items: Folder[];
    type: LibraryItem.FOLDER;
}

export const FolderContextMenu = ({ items, type }: FolderContextMenuProps) => {
    const { ids } = useMemo(() => {
        const ids = items.map((item) => item.id);
        return { ids };
    }, [items]);

    const band = useItemBand(items, type);

    return (
        <ContextMenu.Content band={band && { ...band, variant: 'slim' }}>
            <PlayAction ids={ids} itemType={LibraryItem.FOLDER} />
            <ContextMenu.Divider />
            <AddToPlaylistAction items={ids} itemType={LibraryItem.FOLDER} />
            <ContextMenu.Divider />
            <DownloadAction ids={ids} />
        </ContextMenu.Content>
    );
};
