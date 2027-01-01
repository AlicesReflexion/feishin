import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';

import styles from './opening-bars.module.css';

import { engrave } from '/@/renderer/features/classical/engraving/engrave';
import { PieceOpening } from '/@/shared/types/classical-types';

interface OpeningBarsProps {
    className?: string;
    // Goes over them in the colour of what plays
    isPlaying?: boolean;
    maxHeight: number;
    // How much bigger than usual a short one may become
    maxScale?: number;
    opening: PieceOpening;
}

// The first bars of a piece, in the colour of the text. As a mask, the drawing can't bring anything
// into the page but its shape.
export const OpeningBars = ({
    className,
    isPlaying,
    maxHeight,
    maxScale = 1,
    opening,
}: OpeningBarsProps) => {
    const { t } = useTranslation();
    const { data } = useQuery({
        queryFn: async () => {
            const engraving = await engrave(opening);
            if (!engraving) return null;
            const { height, svg, width } = engraving;
            const image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
            return { height, image, width };
        },
        // The notation would be a long key, and its length tells if it was replaced
        queryKey: ['engraving', opening.id, opening.source, opening.notation.length],
        retry: false,
        staleTime: Infinity,
    });
    if (!data) return null;

    const width = Math.min(data.width * maxScale, (maxHeight * data.width) / data.height);

    return (
        <span
            aria-label={t('page.classical.openingBars')}
            className={clsx(styles.bars, className)}
            role="img"
            style={{ aspectRatio: data.width / data.height, maskImage: data.image, width }}
        >
            {isPlaying && <span className={styles.played} />}
        </span>
    );
};
