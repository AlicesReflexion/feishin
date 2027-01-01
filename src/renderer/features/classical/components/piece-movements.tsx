import clsx from 'clsx';
import { CSSProperties, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './piece-movements.module.css';

import { typeset } from '/@/renderer/utils/typeset';
import { PieceMovement } from '/@/shared/types/classical-types';

// An opera has dozens
const MAX_SHOWN = 12;

interface PieceMovementsProps {
    movements: PieceMovement[];
    onShow: (id: string) => void;
    // The one whose opening bars are shown
    shownId?: string;
    // Those that have opening bars
    withOpening: Set<string>;
}

export const PieceMovements = ({
    movements,
    onShow,
    shownId,
    withOpening,
}: PieceMovementsProps) => {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const shown =
        isOpen || movements.length <= MAX_SHOWN + 2 ? movements : movements.slice(0, MAX_SHOWN);

    return (
        <ol aria-label={t('page.classical.movements')} className={styles.movements}>
            {shown.map(({ depth, id, numeral, title }) => {
                const text = (
                    <>
                        <span className={styles.numeral}>{numeral}</span>
                        <span>{typeset(title)}</span>
                    </>
                );
                const style = { '--depth': depth } as CSSProperties;
                return (
                    <li key={id} style={style}>
                        {withOpening.has(id) ? (
                            <button
                                aria-pressed={id === shownId}
                                className={styles.movement}
                                onClick={() => onShow(id)}
                                title={t('page.classical.openingBars')}
                                type="button"
                            >
                                {text}
                            </button>
                        ) : (
                            <span className={styles.movement}>{text}</span>
                        )}
                    </li>
                );
            })}
            {shown.length < movements.length && (
                <li>
                    <button
                        className={clsx(styles.movement, styles.more)}
                        onClick={() => setIsOpen(true)}
                        type="button"
                    >
                        {t('page.classical.andMore', { count: movements.length - shown.length })}
                    </button>
                </li>
            )}
        </ol>
    );
};
