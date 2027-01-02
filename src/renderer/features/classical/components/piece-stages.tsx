import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './piece-stages.module.css';

import { PenUnderline } from '/@/renderer/features/albums/components/track-underline';
import { Players, PLAYERS } from '/@/renderer/features/classical/utils/piece-kinds';
import { STAGES } from '/@/renderer/features/classical/utils/stages';
import { Drawing, prepareDrawings } from '/@/shared/components/icon/drawing';

prepareDrawings(Object.values(STAGES).map(({ shapes }) => shapes));

// As large as they can be in this
const SIZES = { large: [104, 54], small: [84, 42] };

interface PieceStagesProps {
    // Those the library has something for
    all: Set<Players>;
    chosen?: Players;
    isLarge: boolean;
    // Those the person under the pointer wrote for
    lit?: Set<string>;
    onChoose: (players: Players) => void;
    // Those that would leave something. The others start over.
    possible: Set<Players>;
}

// Who plays, from one person to a whole stage
export const PieceStages = memo((props: PieceStagesProps) => {
    const { all, chosen, isLarge, lit, onChoose, possible } = props;
    const { t } = useTranslation();
    const [maxWidth, maxHeight] = SIZES[isLarge ? 'large' : 'small'];

    return (
        <div className={styles.stages} data-dim={!!lit || undefined}>
            {PLAYERS.map((players, i) => {
                const { box, shapes } = STAGES[players];
                const [, , width, height] = box;
                const scale = Math.min(maxWidth / width, maxHeight / height);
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
                        <span className={styles.drawing} style={{ height: maxHeight }}>
                            <Drawing
                                height={height * scale}
                                shapes={shapes}
                                strokeWidth={1.1 / scale}
                                viewBox={box.join(' ')}
                                width={width * scale}
                            />
                        </span>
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
