import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import styles from './walnut.module.css';

import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import { Icon } from '/@/shared/components/icon/icon';

const key = FILTER_KEYS.ALBUM.FAVORITE;

// Keep the filter when returning from a detail page. Omit false so servers
// don't interpret an unfiltered list as "only items that aren't favorites".
export const useLibraryFavorites = (enabled = true) => {
    const { t } = useTranslation();
    const [params, setParams] = useSearchParams();
    const favorite = (enabled && params.get(key) === 'true') || undefined;

    const toggle = () => {
        const next = new URLSearchParams(params);
        if (favorite) next.delete(key);
        else next.set(key, 'true');
        setParams(next, { replace: true });
    };

    const favoriteButton = enabled && (
        <button
            aria-pressed={!!favorite}
            className={styles.favoriteFilter}
            onClick={toggle}
            type="button"
        >
            <Icon
                fill={favorite ? 'inherit' : undefined}
                icon={favorite ? 'favoriteFill' : 'favorite'}
                size={18}
            />
            {t('page.sidebar.favorites')}
        </button>
    );

    return { favorite, favoriteButton };
};
