import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './piece-related.module.css';

import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import { PieceIndex } from '/@/renderer/features/classical/components/piece-index';
import { OpeningBars } from '/@/renderer/features/classical/engraving/opening-bars';
import { getNameWithOpus } from '/@/renderer/features/classical/utils/piece-facts';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';
import { getSetName } from '/@/renderer/features/classical/utils/set-names';
import { typeset } from '/@/renderer/utils/typeset';
import { Piece, PieceDetail } from '/@/shared/types/classical-types';

// With more of them, their opening bars would be a wall of notes
const MAX_CARDS = 6;

const PieceCard = ({ piece, serverId }: { piece: Piece; serverId: string }) => {
    const { t } = useTranslation();
    const { data: openings } = useQuery(classicalQueries.pieceOpenings(serverId, piece.id));
    const { quoted, title } = getPieceTitle(piece);
    const { recordingCount: count } = piece;

    return (
        <Link
            className={styles.card}
            data-missing={count === 0 || undefined}
            to={piecePath(piece.id)}
        >
            {openings?.[0] && <OpeningBars maxHeight={64} maxScale={0.6} opening={openings[0]} />}
            <span className={styles.name}>{typeset(quoted ? `${title} "${quoted}"` : title)}</span>
            <small>
                {count
                    ? t('page.classical.versionWithCount', { count })
                    : t('page.classical.notHere')}
            </small>
        </Link>
    );
};

interface PieceRelatedProps {
    detail: PieceDetail;
    serverId: string;
}

// What else is in the collection or the series
export const PieceRelated = ({ detail, serverId }: PieceRelatedProps) => {
    const { t } = useTranslation();
    const { parent, piece, related } = detail;
    const others = related.filter(({ id }) => id !== piece.id);
    if (!others.length) return null;
    const heading = piece.isCollection
        ? t('page.classical.inCollection')
        : parent
          ? t('page.classical.moreFrom', { item: getNameWithOpus(parent) })
          : getSetName(related);

    return (
        <section className={styles.related}>
            <svg aria-hidden className={styles.rule} preserveAspectRatio="none" viewBox="0 0 100 5">
                <path d="M0 2.4Q24 1.7 51 2.8T100 2.1" />
            </svg>
            <h2>{typeset(heading)}</h2>
            {others.length > MAX_CARDS ? (
                <PieceIndex
                    currentId={piece.id}
                    isCollection={piece.isCollection || !!parent}
                    pieces={related}
                />
            ) : (
                <div className={styles.cards}>
                    {others.map((other) => (
                        <PieceCard key={other.id} piece={other} serverId={serverId} />
                    ))}
                </div>
            )}
        </section>
    );
};
