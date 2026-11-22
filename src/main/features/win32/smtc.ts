// Windows media controls (SMTC) for the mpv backend. With the web player, Chromium's media
// session covers this; mpv plays outside Chromium, so Feishin publishes the session itself.
// Fed by the same renderer IPC as the Linux MPRIS service (see use-mpris.ts).
import { ipcMain, net } from 'electron';

import { isNativeMediaControlsEnabled } from '../core/player/media-keys';
import { store } from '../core/settings';
import { createSmtc, Smtc, SmtcButton, SmtcStatus } from './smtc-native';

import { getMainWindow } from '/@/main/index';
import log from '/@/main/logger';
import { QueueSong } from '/@/shared/types/domain-types';
import { PlayerStatus } from '/@/shared/types/types';

const BUTTON_CHANNELS: Partial<Record<SmtcButton, string>> = {
    [SmtcButton.NEXT]: 'renderer-player-next',
    [SmtcButton.PAUSE]: 'renderer-player-pause',
    [SmtcButton.PLAY]: 'renderer-player-play',
    [SmtcButton.PREVIOUS]: 'renderer-player-previous',
    [SmtcButton.STOP]: 'renderer-player-stop',
};

const STATUS: Record<PlayerStatus, SmtcStatus> = {
    [PlayerStatus.PAUSED]: SmtcStatus.PAUSED,
    [PlayerStatus.PLAYING]: SmtcStatus.PLAYING,
    [PlayerStatus.STOPPED]: SmtcStatus.STOPPED,
};

let smtc: null | Smtc = null;
let initFailed = false;
let enabled = false;
let durationSeconds = 0;
// Artwork for the current song, kept so repeated updates for the same song don't refetch it.
let artwork: null | { image: Buffer | null; url: string } = null;

const send = (channel: string, ...args: unknown[]) => {
    getMainWindow()?.webContents.send(channel, ...args);
};

// Created lazily: the session is bound to the main window, which exists once the renderer reports
// state. Re-checked on every call because the playback type can change without a restart.
const getSmtc = (): null | Smtc => {
    const wanted = isNativeMediaControlsEnabled();

    if (!smtc && wanted && !initFailed) {
        const window = getMainWindow();
        if (!window) {
            return null;
        }

        try {
            smtc = createSmtc(window.getNativeWindowHandle(), {
                onButton: (button) => {
                    const channel = BUTTON_CHANNELS[button];
                    if (channel) {
                        send(channel);
                    }
                },
                onSeek: (position) => send('request-position', { position }),
            });
            enabled = true;
            log.info('Windows media controls initialized');
        } catch (error) {
            initFailed = true;
            log.error('Windows media controls failed to initialize', error);
            return null;
        }
    }

    if (smtc && enabled !== wanted) {
        smtc.setEnabled(wanted);
        enabled = wanted;
    }

    return wanted ? smtc : null;
};

const withSmtc = (action: string, fn: (controls: Smtc) => void) => {
    try {
        const controls = getSmtc();
        if (controls) {
            fn(controls);
        }
    } catch (error) {
        log.warn(`Windows media controls: ${action} failed`, error);
    }
};

store.onDidChange('playbackType', () => withSmtc('toggle', () => {}));
store.onDidChange('mediaSession', () => withSmtc('toggle', () => {}));

ipcMain.on('update-song', (_event, song: QueueSong | undefined, imageUrl?: null | string) => {
    withSmtc('update song', (controls) => {
        if (!song?.id) {
            durationSeconds = 0;
            controls.clear();
            controls.setStatus(SmtcStatus.CLOSED);
            return;
        }

        durationSeconds = (song.duration || 0) / 1000;
        controls.setMetadata({
            album: song.album || undefined,
            albumArtist: song.albumArtistName || undefined,
            artist: song.artistName || undefined,
            title: song.name || undefined,
            trackNumber: song.trackNumber || undefined,
        });
    });

    if (!song?.id || !imageUrl) {
        artwork = null;
        return;
    }

    if (artwork?.url === imageUrl) {
        const { image } = artwork;
        if (image) {
            withSmtc('update artwork', (controls) => controls.setThumbnail(image));
        }
        return;
    }

    // Fetched up front so the flyout shows it instantly instead of Windows downloading it on open.
    const current = { image: null as Buffer | null, url: imageUrl };
    artwork = current;
    net.fetch(imageUrl)
        .then((res) => {
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            return res.arrayBuffer();
        })
        .then((data) => {
            current.image = Buffer.from(data);
            if (artwork === current) {
                withSmtc('update artwork', (controls) => controls.setThumbnail(current.image!));
            }
        })
        .catch((error) => {
            // Image URLs carry auth tokens; don't log them.
            log.warn('Windows media controls: artwork fetch failed', String(error));
        });
});

ipcMain.on('update-playback', (_event, status: PlayerStatus) => {
    withSmtc('update status', (controls) =>
        controls.setStatus(STATUS[status] ?? SmtcStatus.STOPPED),
    );
});

const updateTimeline = (_event: unknown, positionSeconds: number) => {
    if (durationSeconds > 0) {
        withSmtc('update timeline', (controls) =>
            controls.setTimeline(positionSeconds, durationSeconds),
        );
    }
};

ipcMain.on('update-position', updateTimeline);
ipcMain.on('update-seek', updateTimeline);
