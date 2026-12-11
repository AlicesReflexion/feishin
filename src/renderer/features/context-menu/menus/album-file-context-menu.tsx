import { useTranslation } from 'react-i18next';

import { downloadAlbumFile } from '/@/renderer/utils/download-url';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { AlbumFile, LibraryItem } from '/@/shared/types/domain-types';

interface AlbumFileContextMenuProps {
    items: AlbumFile[];
    selectedCount?: number;
    type: LibraryItem.ALBUM_FILE;
}

export const AlbumFileContextMenu = ({ items, selectedCount }: AlbumFileContextMenuProps) => {
    const { t } = useTranslation();

    // Download handles one file; mixed selections (files plus songs) count every selected row
    const isMultiSelection = items.length > 1 || (selectedCount ?? 0) > 1;

    const onSelect = () => {
        const file = items[0];
        if (!file) return;

        downloadAlbumFile(file._serverId, file.token);
    };

    return (
        <ContextMenu.Content>
            <ContextMenu.Item disabled={isMultiSelection} leftIcon="download" onSelect={onSelect}>
                {t('page.contextMenu.download')}
            </ContextMenu.Item>
        </ContextMenu.Content>
    );
};
