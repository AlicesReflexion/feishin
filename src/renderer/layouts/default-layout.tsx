import clsx from 'clsx';
import isElectron from 'is-electron';
import { useEffect } from 'react';

import styles from './default-layout.module.css';

import {
    ContextMenuController,
    preloadContextMenuView,
} from '/@/renderer/features/context-menu/context-menu-controller';
import { MainContent } from '/@/renderer/layouts/default-layout/main-content';
import { PlayerBar } from '/@/renderer/layouts/default-layout/player-bar';
import { WindowBar } from '/@/renderer/layouts/window-bar';
import { useSettingsStore, useWindowBarStyle } from '/@/renderer/store/settings.store';
import { logger } from '/@/renderer/utils/logger';
import { Platform, PlayerType } from '/@/shared/types/types';

// MPV and DLNA need the desktop app; the web and jukebox players also work in a browser
const WEB_PLAYBACK_TYPES = [PlayerType.WEB, PlayerType.JUKEBOX];

if (!isElectron() && !WEB_PLAYBACK_TYPES.includes(useSettingsStore.getState().playback.type)) {
    useSettingsStore.getState().actions.setSettings({
        playback: {
            type: PlayerType.WEB,
        },
    });
}

interface DefaultLayoutProps {
    shell?: boolean;
}

export const DefaultLayout = ({ shell }: DefaultLayoutProps) => {
    const windowBarStyle = useWindowBarStyle();

    useEffect(() => {
        const preload = () => {
            void preloadContextMenuView().catch((error) =>
                logger.error('Failed to preload context menu', { error: String(error) }),
            );
        };
        if (typeof window.requestIdleCallback === 'function') {
            const id = window.requestIdleCallback(preload);
            return () => window.cancelIdleCallback(id);
        }
        const timer = setTimeout(preload, 1000);
        return () => clearTimeout(timer);
    }, []);

    return (
        <>
            <div
                className={clsx(styles.layout, {
                    [styles.macos]: windowBarStyle === Platform.MACOS,
                    [styles.windows]: windowBarStyle === Platform.WINDOWS,
                })}
                id="default-layout"
            >
                <WindowBar />
                <MainContent shell={shell} />
                <PlayerBar />
            </div>
            <ContextMenuController.Root />
        </>
    );
};
