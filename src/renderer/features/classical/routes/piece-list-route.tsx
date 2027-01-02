import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { classicalQueries } from '/@/renderer/features/classical/api/classical-api';
import { PieceBoard } from '/@/renderer/features/classical/components/piece-board';
import { sortPieces } from '/@/renderer/features/classical/utils/piece-kinds';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { useCurrentServerId } from '/@/renderer/store';
import { Spinner } from '/@/shared/components/spinner/spinner';

const PieceListRoute = () => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId() ?? '';
    const { data, isPending } = useQuery(classicalQueries.owned(serverId));
    const entries = useMemo(() => data && sortPieces(data), [data]);

    return (
        <AnimatedPage className={walnut.printed}>
            {isPending && <Spinner container />}
            {entries && entries.length > 0 && <PieceBoard entries={entries} />}
            {!isPending && !entries?.length && (
                <div className={walnut.page}>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.printTitle}>{t('page.sidebar.pieces')}</h1>
                    </div>
                    <p className={walnut.empty}>{t('page.classical.noPieces')}</p>
                </div>
            )}
        </AnimatedPage>
    );
};

const PieceListRouteWithBoundary = () => (
    <PageErrorBoundary>
        <PieceListRoute />
    </PageErrorBoundary>
);

export default PieceListRouteWithBoundary;
