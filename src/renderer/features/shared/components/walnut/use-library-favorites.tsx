import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import styles from './walnut.module.css';

import { Icon } from '/@/shared/components/icon/icon';

// Keep the filter when returning from a detail page. Omit false so servers
// don't interpret an unfiltered list as "only items that aren't favorites".
export const useLibraryFavorites = (enabled = true) => {
    const { t } = useTranslation();
    const [params, setParams] = useSearchParams();
    const favorite = (enabled && params.get('favorite') === 'true') || undefined;

    const toggle = () => {
        const next = new URLSearchParams(params);
        if (favorite) next.delete('favorite');
        else next.set('favorite', 'true');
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
