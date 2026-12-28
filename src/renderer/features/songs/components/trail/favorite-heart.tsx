import styles from './track-trail.module.css';

import { seedOf } from '/@/renderer/features/songs/components/trail/trail-layout';
import { TrailStep } from '/@/renderer/features/songs/store/trail.store';
import { HeartSticker } from '/@/shared/components/icon/detail-icons';

const CORNERS = ['top left', 'top right', 'bottom left', 'bottom right'];

// On the artwork of a favorite. It keeps its corner on the way to the spot and back.
export const FavoriteHeart = ({ step }: { step: TrailStep }) => {
    if (!step.song.userFavorite) return null;
    const seed = seedOf(step);
    return (
        <span aria-hidden className={styles.favorite} data-corner={CORNERS[seed % CORNERS.length]}>
            <HeartSticker seed={seed >>> 4} />
        </span>
    );
};
