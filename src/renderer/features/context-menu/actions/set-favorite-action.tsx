import { useTranslation } from 'react-i18next';

import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { useCurrentServerId, useShowFavorites } from '/@/renderer/store';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { LibraryItem } from '/@/shared/types/domain-types';

interface SetFavoriteActionProps {
    ids: string[];
    items: { userFavorite: boolean }[];
    itemType: LibraryItem;
}

export const SetFavoriteAction = ({ ids, items, itemType }: SetFavoriteActionProps) => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId();
    const showFavorites = useShowFavorites();

    const setFavorite = useSetFavorite();

    if (!showFavorites) {
        return null;
    }

    // Some of several items may already be favorites. Add the rest first.
    const isFavorite = items.every((item) => item.userFavorite);

    return (
        <ContextMenu.Item
            aria-label={t(isFavorite ? 'action.removeFromFavorites' : 'action.addToFavorites')}
            onSelect={() => {
                if (ids.length && serverId) setFavorite(serverId, ids, itemType, !isFavorite);
            }}
            value={isFavorite && <Icon fill="inherit" icon="favorite" size={16} />}
        >
            {t('common.favorite')}
        </ContextMenu.Item>
    );
};
