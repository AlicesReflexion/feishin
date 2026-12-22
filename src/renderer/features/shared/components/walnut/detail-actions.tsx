import { ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './walnut.module.css';

import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { Icon } from '/@/shared/components/icon/icon';
import { Album, AlbumArtist, LibraryItem } from '/@/shared/types/domain-types';

interface DetailActionsProps {
    children?: ReactNode;
    favoriteDisabled?: boolean;
    item: Album | AlbumArtist;
    onPlay: () => void;
}

export function DetailActions({ children, favoriteDisabled, item, onPlay }: DetailActionsProps) {
    const { t } = useTranslation();
    const setFavorite = useSetFavorite();
    const [wink, setWink] = useState(false);
    const { _itemType: type, _serverId: serverId, id, userFavorite: favorite } = item;

    return (
        <div className={styles.actions}>
            <button className={styles.primaryButton} onClick={onPlay} type="button">
                <Icon icon="detailPlay" size={18} />
                {type === LibraryItem.ALBUM
                    ? t('player.play')
                    : t('page.albumArtistDetail.playArtist')}
            </button>
            <div className={styles.secondaryActions}>
                {children}
                <button
                    aria-label={t(
                        favorite ? 'action.removeFromFavorites' : 'action.addToFavorites',
                    )}
                    className={styles.round}
                    data-liked={favorite || undefined}
                    data-wink={(wink && favorite) || undefined}
                    disabled={favoriteDisabled}
                    onAnimationEnd={() => setWink(false)}
                    onClick={() => {
                        setWink(!favorite);
                        setFavorite(serverId, [id], type, !favorite);
                    }}
                    type="button"
                >
                    <Icon fill={favorite ? 'primary' : undefined} icon="detailFavorite" size={20} />
                </button>
                <button
                    aria-label={t('player.more')}
                    className={styles.round}
                    onClick={(event) =>
                        ContextMenuController.call({
                            cmd:
                                type === LibraryItem.ALBUM
                                    ? { items: [item], type: LibraryItem.ALBUM }
                                    : { items: [item], type: LibraryItem.ALBUM_ARTIST },
                            event,
                        })
                    }
                    type="button"
                >
                    <Icon icon="detailMore" size={20} />
                </button>
            </div>
        </div>
    );
}
