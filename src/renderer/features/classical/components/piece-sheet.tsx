import { Ref } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './piece-sheet.module.css';

import { OpeningBars } from '/@/renderer/features/classical/engraving/opening-bars';
import { getVoiceName } from '/@/renderer/features/classical/utils/piece-facts';
import { PieceOpening } from '/@/shared/types/classical-types';

interface PieceSheetProps {
    isPlaying: boolean;
    // Undefined until the server has answered
    opening?: PieceOpening;
    ref?: Ref<HTMLElement>;
}

// The opening bars in the place of a cover. Most licenses want to be named.
export const PieceSheet = ({ isPlaying, opening, ref }: PieceSheetProps) => {
    const { t } = useTranslation();
    const voice = opening && getVoiceName(opening.voice);
    const notes = opening && [voice, opening.isOther && t('page.classical.otherVersion')];
    const credit = opening && [opening.source, opening.license].filter(Boolean).join(', ');

    return (
        <figure className={styles.sheet} ref={ref}>
            <div className={styles.paper}>
                {opening && (
                    <OpeningBars
                        isPlaying={isPlaying}
                        key={opening.id}
                        maxHeight={300}
                        maxScale={1.15}
                        opening={opening}
                    />
                )}
            </div>
            <figcaption className={styles.caption}>
                <span>{notes?.filter(Boolean).join(', ')}</span>
                {opening?.url ? (
                    <a href={opening.url} rel="noopener noreferrer" target="_blank">
                        {credit}
                    </a>
                ) : (
                    credit
                )}
            </figcaption>
        </figure>
    );
};
