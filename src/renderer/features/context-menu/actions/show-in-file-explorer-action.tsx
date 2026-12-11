import { useTranslation } from 'react-i18next';

import { useShowSongInFolder } from '/@/renderer/features/folders/hooks/use-show-song-in-folder';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { Album, LibraryItem, Song } from '/@/shared/types/domain-types';

interface ShowInFileExplorerActionProps {
    items: Album[] | Song[];
}

export const ShowInFileExplorerAction = ({ items }: ShowInFileExplorerActionProps) => {
    const { t } = useTranslation();
    const item = items[0];
    const isAlbum = item?._itemType === LibraryItem.ALBUM;
    const song = isAlbum ? item.songs?.[0] : item;
    const { resolvedPath, showInFolder } = useShowSongInFolder(song);

    if (!showInFolder || (isAlbum && (!song || items.length !== 1))) return null;

    return (
        <ContextMenu.Item
            disabled={items.length !== 1 || !resolvedPath}
            leftIcon="folder"
            onSelect={showInFolder}
        >
            {t(isAlbum ? 'page.itemDetail.openAlbumFolder' : 'page.itemDetail.openFile')}
        </ContextMenu.Item>
    );
};
