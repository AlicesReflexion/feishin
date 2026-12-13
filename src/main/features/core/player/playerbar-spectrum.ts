import type { BrowserWindow } from 'electron';
import type MpvAPI from 'node-mpv';

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { createSpectrumParser, spectrumFilter, spectrumTag } from './mpv-spectrum';
import { subscribeMpvSpectrum } from './mpv-spectrum-stream';

import log from '/@/main/logger';

export function createPlayerbarSpectrum(
    mpv: MpvAPI,
    binary: string,
    socket: string,
    script: string,
    window: BrowserWindow,
) {
    let requested = false;
    let playing = false;
    let disposed = false;
    let attempted = false;
    let ready = false;
    let enabled = false;
    let unsubscribe: (() => void) | undefined;

    async function setup() {
        attempted = true;
        try {
            if (!(await supportsSpectrum(binary))) throw new Error();
            if (disposed) return;
            await mpv.command('load-script', [script]);
            ready = true;
            update();
        } catch {
            log.warn('MPV player bar spectrum unavailable for this player');
        }
    }

    function update() {
        if (disposed || window.isDestroyed()) return;
        const visible =
            requested && window.isVisible() && !window.isMinimized() && window.isFocused();
        if (!ready) {
            if (visible && !attempted) void setup();
            return;
        }
        if (visible !== enabled) {
            enabled = visible;
            // Lua reads this only on the next preloaded track. Never rebuild
            // the WASAPI filter chain just because the window lost focus.
            void mpv
                .setProperty('user-data/feishin-spectrum', visible ? spectrumFilter : '')
                .catch(() => log.warn('Could not update MPV spectrum preference'));
        }
        if (!visible || !playing) {
            unsubscribe?.();
            unsubscribe = undefined;
        } else if (!unsubscribe) {
            unsubscribe = subscribeMpvSpectrum(
                socket,
                (db) => {
                    if (!disposed && !window.isDestroyed() && !window.webContents.isDestroyed()) {
                        window.webContents.send('player-spectrum', db);
                    }
                },
                () => log.warn('MPV spectrum connection lost'),
            );
        }
    }

    const events = ['blur', 'focus', 'hide', 'minimize', 'restore', 'show'] as const;
    const emitter: NodeJS.EventEmitter = window;
    for (const event of events) emitter.on(event, update);

    return {
        dispose() {
            disposed = true;
            unsubscribe?.();
            for (const event of events) emitter.removeListener(event, update);
        },
        async setEq(filters: string) {
            if (ready) {
                try {
                    await mpv.command('script-message-to', [spectrumTag, 'set-eq', filters]);
                    return;
                } catch {
                    log.warn('Applying EQ directly because the MPV spectrum script is unavailable');
                }
            }
            await mpv.setProperty('af', filters);
        },
        setVisible(visible: boolean, isPlaying: boolean) {
            requested = visible;
            playing = isPlaying;
            update();
        },
    };
}

// Probe a generated signal in a separate silent process once per enabled MPV
// instance. A missing FFmpeg filter must never be discovered on live playback.
async function supportsSpectrum(binary: string) {
    const { stdout } = await promisify(execFile)(
        binary,
        [
            '--no-config',
            '--load-scripts=no',
            '--no-video',
            '--ao=null',
            '--ao-null-untimed',
            '--msg-level=ffmpeg=v',
            '--af=' + spectrumFilter,
            'av://lavfi:sine=frequency=250:sample_rate=44100:duration=0.2,aformat=channel_layouts=stereo',
        ],
        { timeout: 5000, windowsHide: true },
    );
    const parse = createSpectrumParser();
    return stdout.split(/\r?\n/).some((line) => parse(line.replace(/^\[ffmpeg\] /, '')));
}
