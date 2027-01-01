import { useTranslation } from 'react-i18next';

import styles from './disc-title.module.css';

import { typeset } from '/@/renderer/utils/typeset';
import { Song } from '/@/shared/types/domain-types';

// By the first song of the disc
export const DiscTitle = ({ song }: { song: Song }) => {
    const { t } = useTranslation();

    return (
        <h2 className={styles.discTitle}>
            <span className={styles.discNumber}>
                {t('common.disc')} {song.discNumber}
            </span>
            {song.discSubtitle && typeset(song.discSubtitle)}
        </h2>
    );
};
