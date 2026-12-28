import clsx from 'clsx';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './library-tracks-route.module.css';

import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useLibraryFavorites } from '/@/renderer/features/shared/components/walnut/use-library-favorites';
import walnut from '/@/renderer/features/shared/components/walnut/walnut.module.css';
import { TrackTrail } from '/@/renderer/features/songs/components/trail/track-trail';
import { useTrailActions, useTrailFavorites } from '/@/renderer/features/songs/hooks/use-trail';
import { TrailView, useTrail, useTrailStore } from '/@/renderer/features/songs/store/trail.store';
import { useCurrentServerId } from '/@/renderer/store';
import { logger } from '/@/renderer/utils/logger';
import { Icon } from '/@/shared/components/icon/icon';
import { Spinner } from '/@/shared/components/spinner/spinner';

// One that goes along how songs are related, and one through the favorites. They have nothing to do
// with each other, so each has its own songs and its own past.
const LibraryTracks = () => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId();
    const { favorite, favoriteButton } = useLibraryFavorites();
    const view: TrailView = favorite ? 'favorites' : 'discover';
    const isLoaded = useTrailStore((state) => state.isLoaded);
    const trail = useTrail(serverId, view);
    const { play, start } = useTrailActions(serverId, view);
    useTrailFavorites(serverId);
    const [failed, setFailed] = useState<{ type: 'empty' | 'error'; view: TrailView }>();
    const problem = failed?.view === view ? failed.type : undefined;

    const begin = useCallback(async () => {
        setFailed(undefined);
        try {
            if (!(await start())) setFailed({ type: 'empty', view });
        } catch (error) {
            logger.error('Failed to start a trail', { error: String(error) });
            setFailed({ type: 'error', view });
        }
    }, [start, view]);
    const isMissing = isLoaded && !trail;
    useEffect(() => {
        if (isMissing) void begin();
    }, [begin, isMissing]);

    return (
        <AnimatedPage className={walnut.printed}>
            <div className={clsx(walnut.page, walnut.pageWide, styles.head)}>
                <div className={walnut.pagehead}>
                    <h1 className={walnut.printTitle}>{t('page.sidebar.tracks')}</h1>
                    <div className={walnut.controls}>
                        <button
                            className={walnut.favoriteFilter}
                            onClick={() => void begin()}
                            type="button"
                        >
                            <Icon icon="refresh" size={18} />
                            {t('page.trackTrail.newPage')}
                        </button>
                        {favoriteButton}
                    </div>
                </div>
                {problem && (
                    <p className={walnut.empty}>
                        {problem === 'error'
                            ? t('error.genericError')
                            : t(favorite ? 'page.favorites.emptyTracks' : 'page.trackTrail.empty')}
                    </p>
                )}
            </div>
            {trail && <TrackTrail key={trail.id} onPlay={play} trail={trail} />}
            {!trail && !problem && <Spinner container />}
        </AnimatedPage>
    );
};

const LibraryTracksRoute = () => (
    <PageErrorBoundary>
        <LibraryTracks />
    </PageErrorBoundary>
);
export default LibraryTracksRoute;
