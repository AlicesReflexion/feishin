import { useTranslation } from 'react-i18next';

import { useItemImageUrl } from '/@/renderer/components/item-image/item-image';
import { useCoverColor } from '/@/renderer/hooks/use-cover-color';
import { MenuBand } from '/@/shared/components/menu-sheet/menu-band';
import { LibraryItem } from '/@/shared/types/domain-types';

interface BandItem {
    _serverId: string;
    albumArtistName?: string;
    artistName?: string;
    imageId?: null | string;
    imageUrl?: null | string;
    name: string;
}

/** Names the items that a context menu acts on, in the color of the first one's cover */
export const useItemBand = (items: BandItem[], itemType: LibraryItem): MenuBand | undefined => {
    const { t } = useTranslation();
    const item = items.at(0);
    const color = useCoverColor(
        useItemImageUrl({
            id: item?.imageId || undefined,
            imageUrl: item?.imageUrl,
            itemType,
            serverId: item?._serverId,
            type: 'table',
        }),
    );

    if (!item) return undefined;

    return {
        color,
        subtitle:
            items.length > 1
                ? `+${t('common.itemsMore', { count: items.length - 1 })}`
                : item.artistName || item.albumArtistName,
        title: item.name,
    };
};
