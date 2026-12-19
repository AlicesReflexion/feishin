import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import styles from './walnut.module.css';

import { DetailFallback, getBackAction, usePageHistory } from '/@/renderer/router/page-history';
import { Icon } from '/@/shared/components/icon/icon';

export function DetailBackButton({ fallback, title }: { fallback: DetailFallback; title: string }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const index = usePageHistory(title);

    const { goBack, label } = getBackAction(index, fallback, navigate, t);

    return (
        <div className={styles.crumb}>
            <button onClick={goBack} type="button">
                <Icon icon="arrowLeftS" size={15} />
                <span className={styles.crumbLabel}>{label}</span>
            </button>
        </div>
    );
}
