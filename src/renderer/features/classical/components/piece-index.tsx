import partition from 'lodash/partition';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './piece-index.module.css';

import { getOpus } from '/@/renderer/features/classical/utils/piece-facts';
import { getPieceLabels, getPieceNames } from '/@/renderer/features/classical/utils/piece-labels';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';
import { typeset } from '/@/renderer/utils/typeset';
import { Piece } from '/@/shared/types/classical-types';

// Names of what isn't in the library, before the rest is folded away
const MAX_MISSING = 6;

interface PieceIndexProps {
    // The one that is open
    currentId?: string;
    // If something else on the page tells about the one under the pointer
    hasPreview?: boolean;
    // Or else they are a series, or of the same kind
    isCollection?: boolean;
    // Of all kinds, where a number wouldn't say of what
    isMixed?: boolean;
    // Those to look at
    marked?: Set<string>;
    pieces: Piece[];
}

// Pieces next to each other, as numbers if they have nothing else. What the library has is printed,
// and what it doesn't have is pencilled in.
export const PieceIndex = ({
    currentId,
    hasPreview,
    isCollection,
    isMixed,
    marked,
    pieces,
}: PieceIndexProps) => {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const { hiddenCount, isSeries, items } = useMemo(() => {
        const labels = isMixed
            ? getPieceNames(pieces).map((text) => ({ isNumber: false, text }))
            : getPieceLabels(pieces, isCollection);
        const items = pieces.map((piece, i) => ({ label: labels[i], piece }));
        const isSeries = labels.some(({ isNumber }) => isNumber);
        const [printed, missing] = partition(
            items,
            ({ piece }) => piece.recordingCount > 0 || piece.id === currentId,
        );
        const isFolded = !isSeries && printed.length > 0 && missing.length > MAX_MISSING;
        if (isSeries || (isCollection && !isFolded)) return { hiddenCount: 0, isSeries, items };
        return {
            hiddenCount: isFolded ? missing.length : 0,
            isSeries,
            items: [...printed, ...missing],
        };
    }, [currentId, isCollection, isMixed, pieces]);
    const shown = isOpen ? items : items.slice(0, items.length - hiddenCount);

    return (
        <ul className={styles.index} data-series={isSeries || undefined}>
            {shown.map(({ label, piece }) => {
                const { recordingCount: count } = piece;
                const { quoted, title } = getPieceTitle(piece);
                const name = [quoted ? `${title} "${quoted}"` : title, getOpus(piece)]
                    .filter(Boolean)
                    .join(', ');
                return (
                    <li key={piece.id}>
                        <Link
                            aria-current={piece.id === currentId ? 'page' : undefined}
                            className={styles.piece}
                            data-marked={marked?.has(piece.id) || undefined}
                            data-missing={count === 0 || undefined}
                            data-number={label.isNumber || undefined}
                            data-piece={piece.id}
                            title={hasPreview ? undefined : typeset(name)}
                            to={piecePath(piece.id)}
                        >
                            {typeset(label.text)}
                            {count > 1 && (
                                <sup
                                    aria-label={t('page.classical.versionWithCount', { count })}
                                    className={styles.count}
                                >
                                    {count}
                                </sup>
                            )}
                        </Link>
                    </li>
                );
            })}
            {!isOpen && hiddenCount > 0 && (
                <li>
                    <button
                        className={styles.piece}
                        data-missing
                        onClick={() => setIsOpen(true)}
                        type="button"
                    >
                        {t('page.classical.andMore', { count: hiddenCount })}
                    </button>
                </li>
            )}
        </ul>
    );
};
