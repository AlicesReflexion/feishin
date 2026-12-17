import { ipcMain, net } from 'electron';

// Windows media controls (SMTC) for the mpv backend. With the web player, Chromium's media
// session covers this; mpv plays outside Chromium, so Feishin publishes the session itself.
// Fed by the same renderer IPC as the Linux MPRIS service (see use-mpris.ts).
import type { Smtc } from './smtc-native';

import { isNativeMediaControlsEnabled } from '../core/player/media-keys';
import { store } from '../core/settings';

import { getMainWindow } from '/@/main/index';
import log from '/@/main/logger';
import { QueueSong } from '/@/shared/types/domain-types';
import { PlayerStatus } from '/@/shared/types/types';

// Must match SmtcButton and SmtcStatus values in ./smtc-native.ts so koffi is only loaded
// when native Windows media controls are actually enabled (mpv backend).
const BUTTON_CHANNELS: Partial<Record<number, string>> = {
    0: 'renderer-player-play',
    1: 'renderer-player-pause',
    2: 'renderer-player-stop',
    6: 'renderer-player-next',
    7: 'renderer-player-previous',
};

const SMTC_STATUS_CLOSED = 0;
const SMTC_STATUS_STOPPED = 2;
const SMTC_STATUS_PLAYING = 3;
const SMTC_STATUS_PAUSED = 4;

const STATUS: Record<PlayerStatus, number> = {
    [PlayerStatus.PAUSED]: SMTC_STATUS_PAUSED,
    [PlayerStatus.PLAYING]: SMTC_STATUS_PLAYING,
    [PlayerStatus.STOPPED]: SMTC_STATUS_STOPPED,
};

let smtc: null | Smtc = null;
let smtcInitPromise: null | Promise<null | Smtc> = null;
let initFailed = false;
let enabled = false;
let durationSeconds = 0;

// Artwork is fetched here and handed to Windows from memory; otherwise Windows downloads it each
// time the flyout opens. Cached by URL for the current song and its queue neighbours, so a skip
// shows the cover at once. Tracks of one album share a URL, so its cover is fetched once.
type Artwork = { image: Buffer | null; loaded: Promise<void> };
const artworkCache = new Map<string, Artwork>();
let currentArtworkUrl: null | string = null;

const loadArtwork = (url: string): Artwork => {
    const cached = artworkCache.get(url);
    if (cached) {
        return cached;
    }

    const entry: Artwork = {
        image: null,
        loaded: net
            .fetch(url)
            .then((res) => {
                if (!res.ok) {
                    throw new Error(`HTTP ${res.status}`);
                }
                return res.arrayBuffer();
            })
            .then((data) => {
                entry.image = Buffer.from(data);
            })
            .catch((error) => {
                // Forget the failure so a later update retries. Image URLs carry auth tokens; don't log them.
                if (artworkCache.get(url) === entry) {
                    artworkCache.delete(url);
                }
                log.warn('Windows media controls: artwork fetch failed', String(error));
            }),
    };
    artworkCache.set(url, entry);
    return entry;
};

const send = (channel: string, ...args: unknown[]) => {
    getMainWindow()?.webContents.send(channel, ...args);
};

// Created lazily: the session is bound to the main window, which exists once the renderer reports
// state. Re-checked on every call because the playback type can change without a restart.
const getSmtc = async (): Promise<null | Smtc> => {
    const wanted = isNativeMediaControlsEnabled();

    if (!smtc && wanted && !initFailed) {
        if (!smtcInitPromise) {
            const window = getMainWindow();
            if (!window) {
                return null;
            }

            smtcInitPromise = import('./smtc-native')
                .then(({ createSmtc }) => {
                    const currentWindow = getMainWindow();
                    if (!currentWindow || currentWindow.isDestroyed()) {
                        return null;
                    }
                    smtc = createSmtc(currentWindow.getNativeWindowHandle(), {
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
                    return smtc;
                })
                .catch((error) => {
                    initFailed = true;
                    log.error('Windows media controls failed to initialize', error);
                    return null;
                })
                .finally(() => {
                    smtcInitPromise = null;
                });
        }

        await smtcInitPromise;
    }

    const latestWanted = isNativeMediaControlsEnabled();
    if (smtc && enabled !== latestWanted) {
        smtc.setEnabled(latestWanted);
        enabled = latestWanted;
    }

    return latestWanted ? smtc : null;
};

const withSmtc = (action: string, fn: (controls: Smtc) => void) => {
    void getSmtc()
        .then((controls) => {
            if (controls) {
                fn(controls);
            }
        })
        .catch((error) => {
            log.warn(`Windows media controls: ${action} failed`, error);
        });
};

store.onDidChange('playbackType', () => withSmtc('toggle', () => {}));
store.onDidChange('mediaSession', () => withSmtc('toggle', () => {}));

ipcMain.on('update-song', (_event, song: QueueSong | undefined, imageUrl?: null | string) => {
    currentArtworkUrl = song?.id && imageUrl ? imageUrl : null;
    const url = currentArtworkUrl;
    const art = url && isNativeMediaControlsEnabled() ? loadArtwork(url) : null;

    withSmtc('update song', (controls) => {
        if (!song?.id) {
            durationSeconds = 0;
            controls.clear();
            controls.setStatus(SMTC_STATUS_CLOSED);
            return;
        }

        durationSeconds = (song.duration || 0) / 1000;
        controls.setMetadata({
            album: song.album || undefined,
            albumArtist: song.albumArtistName || undefined,
            artist: song.artistName || undefined,
            thumbnail: art?.image ?? undefined,
            title: song.name || undefined,
            trackNumber: song.trackNumber || undefined,
        });
    });

    if (art && !art.image) {
        art.loaded.then(() => {
            if (art.image && currentArtworkUrl === url) {
                withSmtc('update artwork', (controls) => controls.setThumbnail(art.image!));
            }
        });
    }
});

// Sent after update-song, so pruning here keeps the current cover too.
ipcMain.on('prefetch-artwork', (_event, urls: string[]) => {
    const keep = new Set([currentArtworkUrl, ...urls]);
    for (const url of artworkCache.keys()) {
        if (!keep.has(url)) {
            artworkCache.delete(url);
        }
    }

    if (isNativeMediaControlsEnabled()) {
        urls.forEach(loadArtwork);
    }
});

ipcMain.on('update-playback', (_event, status: PlayerStatus) => {
    withSmtc('update status', (controls) =>
        controls.setStatus(STATUS[status] ?? SMTC_STATUS_STOPPED),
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
