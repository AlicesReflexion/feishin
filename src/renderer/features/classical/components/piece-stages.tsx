import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './piece-stages.module.css';

import { PenUnderline } from '/@/renderer/features/albums/components/track-underline';
import { Players, PLAYERS } from '/@/renderer/features/classical/utils/piece-kinds';
import { STAGES } from '/@/renderer/features/classical/utils/stages';
import { Drawing, prepareDrawings } from '/@/shared/components/icon/drawing';

prepareDrawings(Object.values(STAGES).map(({ shapes }) => shapes));

interface PieceStagesProps {
    // Those the library has something for
    all: Set<Players>;
    chosen?: Players;
    // Those the person under the pointer wrote for
    lit?: Set<string>;
    onChoose: (players: Players) => void;
    // Those that would leave something. The others start over.
    possible: Set<Players>;
}

// Who plays, from one person to a whole stage
export const PieceStages = memo(({ all, chosen, lit, onChoose, possible }: PieceStagesProps) => {
    const { t } = useTranslation();

    return (
        <div className={styles.stages} data-dim={!!lit || undefined}>
            {PLAYERS.map((players, i) => {
                const { shapes, sheet } = STAGES[players];
                return (
                    <button
                        aria-pressed={players === chosen}
                        className={styles.stage}
                        data-hover={`players:${players}`}
                        data-lit={lit?.has(players) || undefined}
                        data-other={!possible.has(players) || undefined}
                        disabled={!all.has(players)}
                        key={players}
                        onClick={() => onChoose(players)}
                        type="button"
                    >
                        <Drawing
                            height={51}
                            shapes={shapes}
                            sheet={sheet}
                            strokeWidth={sheet[0] / 92 + 0.2}
                            width={92}
                        />
                        <span className={styles.label}>
                            {t(`page.classical.players.${players}`)}
                            {players === chosen && <PenUnderline index={i * 5} />}
                        </span>
                    </button>
                );
            })}
        </div>
    );
});
