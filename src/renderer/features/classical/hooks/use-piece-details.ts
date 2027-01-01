import { useTranslation } from 'react-i18next';

import { getForces, getOpus } from '/@/renderer/features/classical/utils/piece-facts';
import { Piece } from '/@/shared/types/classical-types';

// "in C major, Op. 26", or "for piano, M. 55" without a key
export const usePieceDetails = () => {
    const { t } = useTranslation();

    return (piece: Piece, parent?: null | Piece) => {
        const forces = getForces(piece);
        const opus = getOpus(piece);
        // What the collection is called by is above it already
        const isKnown =
            parent && (parent.opus ? piece.opus : parent.catalogue && opus === getOpus(parent));
        return [
            piece.key
                ? t('page.classical.inKey', { key: piece.key })
                : !parent &&
                  forces.length > 0 &&
                  t('page.classical.forForces', { forces: forces.join(', ') }),
            !isKnown && opus,
        ]
            .filter(Boolean)
            .join(', ');
    };
};
