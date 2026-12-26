import { useMemo } from 'react';

import { AddToPlaylistAction } from '/@/renderer/features/context-menu/actions/add-to-playlist-action';
import { PlayAction } from '/@/renderer/features/context-menu/actions/play-action';
import { useItemBand } from '/@/renderer/features/context-menu/hooks/use-item-band';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { Genre, LibraryItem } from '/@/shared/types/domain-types';

interface GenreContextMenuProps {
    items: Genre[];
    type: LibraryItem.GENRE;
}

export const GenreContextMenu = ({ items, type }: GenreContextMenuProps) => {
    const { ids } = useMemo(() => {
        const ids = items.map((item) => item.id);
        return { ids };
    }, [items]);

    const band = useItemBand(items, type);

    return (
        <ContextMenu.Content band={band && { ...band, variant: 'slim' }}>
            <PlayAction ids={ids} itemType={type} />
            <ContextMenu.Divider />
            <AddToPlaylistAction items={ids} itemType={type} />
        </ContextMenu.Content>
    );
};
