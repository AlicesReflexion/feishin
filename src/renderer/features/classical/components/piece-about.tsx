import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './programme-cast.module.css';

import { getNameWithOpus, getPeriods } from '/@/renderer/features/classical/utils/piece-facts';
import { piecePath } from '/@/renderer/features/classical/utils/piece-path';
import { typeset } from '/@/renderer/utils/typeset';
import { Piece, PieceDetail } from '/@/shared/types/classical-types';

// An orchestra can be a list of every instrument in it
const MAX_FORCES = 8;

const PieceLink = ({ piece }: { piece: Piece }) => (
    <Link className={styles.link} to={piecePath(piece.id)}>
        {typeset(getNameWithOpus(piece))}
    </Link>
);

// What is known about a piece, each on a line
export const PieceAbout = ({ detail }: { detail: PieceDetail }) => {
    const { t } = useTranslation();
    const { composer, original, parent, piece } = detail;
    const { arrangers, coComposers, form, name, nameEnglish, premiered, published, scoring } =
        piece;
    const forces = scoring.slice(0, MAX_FORCES).join(', ');
    const hidden = scoring.length - MAX_FORCES;
    const lines: [string, ReactNode][] = [
        ['originalName', nameEnglish && nameEnglish !== name && typeset(name)],
        ['form', form],
        [
            'writtenFor',
            hidden > 0 ? `${forces} ${t('page.classical.andMore', { count: hidden })}` : forces,
        ],
        ['period', composer && getPeriods(composer).join(', ')],
        ['partOf', parent && <PieceLink piece={parent} />],
        ['versionOf', original && <PieceLink piece={original} />],
        ['coComposers', typeset(coComposers.join(', '))],
        ['arrangers', typeset(arrangers.join(', '))],
        ['published', published],
        ['premiered', premiered],
    ];
    const known = lines.filter(([, value]) => value);
    if (!known.length) return null;

    return (
        <dl className={styles.cast}>
            {known.map(([label, value]) => (
                <div className={styles.line} key={label}>
                    <dt>{t(`page.classical.about.${label}` as 'page.classical.about.form')}</dt>
                    <dd>{value}</dd>
                </div>
            ))}
        </dl>
    );
};
