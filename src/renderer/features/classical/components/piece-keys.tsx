import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './piece-keys.module.css';

import { CIRCLE_SIZE, KeyId, KEYS } from '/@/renderer/features/classical/utils/keys';
import { Takes } from '/@/shared/components/icon/sketch';

interface PieceKeysProps {
    // Those the library has something in
    all: Set<KeyId>;
    chosen?: KeyId;
    // How many pieces there would be in each. The others start over.
    counts: Record<KeyId, number | undefined>;
    hovered?: KeyId;
    // Those the person under the pointer wrote in
    lit?: Set<string>;
    onChoose: (key: KeyId) => void;
}

// The circle of fifths: the major keys, and inside of them the minor ones with the same notes
export const PieceKeys = memo((props: PieceKeysProps) => {
    const { all, chosen, counts, hovered, lit, onChoose } = props;
    const { t } = useTranslation();
    const most = Math.max(1, ...KEYS.map(({ id }) => counts[id] ?? 0));
    const shown = KEYS.find(({ id }) => id === (hovered ?? chosen));

    return (
        <div className={styles.keys} data-dim={!!lit || undefined}>
            <svg
                height={CIRCLE_SIZE}
                viewBox={`0 0 ${CIRCLE_SIZE} ${CIRCLE_SIZE}`}
                width={CIRCLE_SIZE}
            >
                {KEYS.map(({ id, takes, target }) => {
                    const count = counts[id] ?? 0;
                    const drawing = (
                        <g
                            className={styles.band}
                            style={{ fillOpacity: count && 0.06 + 0.5 * Math.sqrt(count / most) }}
                        >
                            <Takes>{(take) => <path d={takes[take]} />}</Takes>
                        </g>
                    );
                    if (!all.has(id)) {
                        return (
                            <g className={styles.key} data-other key={id}>
                                {drawing}
                            </g>
                        );
                    }
                    return (
                        <g
                            aria-label={id}
                            aria-pressed={id === chosen}
                            className={styles.key}
                            data-hover={`key:${id}`}
                            data-lit={lit?.has(id) || undefined}
                            data-other={!count || undefined}
                            key={id}
                            onClick={() => onChoose(id)}
                            onKeyDown={(event) => {
                                if (event.key !== 'Enter' && event.key !== ' ') return;
                                event.preventDefault();
                                onChoose(id);
                            }}
                            role="button"
                            tabIndex={0}
                        >
                            <path className={styles.target} d={target} />
                            {drawing}
                        </g>
                    );
                })}
            </svg>
            {shown && (
                <span aria-hidden className={styles.middle}>
                    <span>{shown.tonic}</span>
                    <span>{shown.mode}</span>
                    {!!counts[shown.id] && (
                        <small>
                            {t('page.classical.pieceWithCount', { count: counts[shown.id] })}
                        </small>
                    )}
                </span>
            )}
        </div>
    );
});
