import { Trans, useTranslation } from 'react-i18next';

import styles from './composer-life.module.css';

import { getPeriods } from '/@/renderer/features/classical/utils/piece-facts';
import { Composer } from '/@/shared/types/classical-types';

const getYear = (date: null | string) => date?.slice(0, 4);

// When they lived, in the place of when their albums came out
export const ComposerLife = ({ composer }: { composer: Composer }) => {
    const { t } = useTranslation();
    const [born, died] = [getYear(composer.born), getYear(composer.died)];
    if (born && died) return t('page.classical.life', { born, died });
    if (born) return t('page.classical.born', { year: born });
    return died ? t('page.classical.died', { year: died }) : null;
};

// "between Classical and Romantic", or from when their music is
export const ComposerPeriod = ({ composer }: { composer: Composer }) => {
    const { t } = useTranslation();
    const { firstYear, lastYear } = composer;
    const periods = getPeriods(composer);

    if (periods.length === 2) {
        const [from, to] = periods;
        return (
            <p className={styles.period}>
                <Trans
                    components={{ em: <em /> }}
                    i18nKey="page.classical.betweenPeriods"
                    values={{ from, to }}
                />
            </p>
        );
    }
    if (periods.length) {
        return (
            <p className={styles.period}>
                <em>{periods.join(', ')}</em>
            </p>
        );
    }
    if (!firstYear || !lastYear || firstYear === lastYear) return null;
    return (
        <p className={styles.period}>
            {t('page.classical.composing', { from: firstYear, to: lastYear })}
        </p>
    );
};
