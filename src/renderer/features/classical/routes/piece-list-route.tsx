import { useTranslation } from 'react-i18next';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';

// Stands in for a grid that isn't designed yet
const PieceListRoute = () => {
    const { t } = useTranslation();

    return (
        <AnimatedPage className={walnut.printed}>
            <NativeScrollArea noHeader>
                <div className={walnut.page}>
                    <div className={walnut.pagehead}>
                        <h1 className={walnut.printTitle}>{t('page.sidebar.pieces')}</h1>
                    </div>
                    <p className={walnut.empty}>{t('page.classical.noGrid')}</p>
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const PieceListRouteWithBoundary = () => (
    <PageErrorBoundary>
        <PieceListRoute />
    </PageErrorBoundary>
);

export default PieceListRouteWithBoundary;
