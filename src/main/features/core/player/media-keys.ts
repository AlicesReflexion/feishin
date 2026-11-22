import { BrowserWindow, globalShortcut, systemPreferences } from 'electron';

import { store } from '../settings';

import { isLinux, isMacOS, isWindows } from '/@/main/env';
import { PlayerType } from '/@/shared/types/types';

// Windows + mpv: Feishin publishes its own media controls session (features/win32/smtc.ts),
// since Chromium's media session only covers the web player.
export const isNativeMediaControlsEnabled = () =>
    isWindows() &&
    (store.get('mediaSession', false) as boolean) &&
    store.get('playbackType', PlayerType.WEB) === PlayerType.LOCAL;

export const enableMediaKeys = (window: BrowserWindow | null) => {
    if (isMacOS()) {
        const shouldPrompt = store.get('should_prompt_accessibility', true) as boolean;
        const shownWarning = store.get('shown_accessibility_warning', false) as boolean;
        const trusted = systemPreferences.isTrustedAccessibilityClient(shouldPrompt);

        if (shouldPrompt) {
            store.set('should_prompt_accessibility', false);
        }

        if (!trusted && !shownWarning) {
            window?.webContents.send('toast-from-main', {
                message:
                    'Feishin is not a trusted accessibility client. Media keys will not work until this setting is changed',
                type: 'warning',
            });
            store.set('shown_accessibility_warning', true);
        }
    }

    const enableMediaSession = store.get('mediaSession', false) as boolean;
    const playbackType = store.get('playbackType', PlayerType.WEB) as PlayerType;

    if (
        (!enableMediaSession || isLinux() || playbackType !== PlayerType.WEB) &&
        !isNativeMediaControlsEnabled()
    ) {
        globalShortcut.register('MediaStop', () => {
            window?.webContents.send('renderer-player-stop');
        });

        globalShortcut.register('MediaPlayPause', () => {
            window?.webContents.send('renderer-player-play-pause');
        });

        globalShortcut.register('MediaNextTrack', () => {
            window?.webContents.send('renderer-player-next');
        });

        globalShortcut.register('MediaPreviousTrack', () => {
            window?.webContents.send('renderer-player-previous');
        });
    }
};

export const disableMediaKeys = () => {
    globalShortcut.unregister('MediaStop');
    globalShortcut.unregister('MediaPlayPause');
    globalShortcut.unregister('MediaNextTrack');
    globalShortcut.unregister('MediaPreviousTrack');
};
