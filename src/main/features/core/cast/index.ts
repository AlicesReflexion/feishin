// Google Cast backend for the casting player. It answers the same `dlna-*` IPC channels the
// renderer's cast engine already uses, so the player and its UI did not need to change.
import type {
    CastMediaStatus,
    CastSession,
    CastVolume,
    Client,
    DefaultMediaReceiver,
} from 'castv2-client';

import { ChildProcess, execSync, spawn } from 'child_process';
import { createHash } from 'crypto';
import { ipcMain } from 'electron';
import { createReadStream, existsSync, readdirSync, statSync, unlinkSync } from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';

import { getMainWindow } from '../../../index';

import log from '/@/main/logger';

// Media URLs handed to the Cast device get this scheme, host and port (path and query are kept),
// so the device reaches the music server directly instead of through the HTTPS proxy, whose
// certificate does not cover an IP address.
const CAST_MEDIA_ORIGIN = new URL('http://192.168.1.100:4747');

interface CastDevice {
    controlUrl: string;
    id: string;
    location: string;
    name: string;
    renderingControlUrl: string;
}

interface TrackMetadata {
    albumArtUrl?: string;
    albumName?: string;
    artistName?: string;
    autoPlay?: boolean;
    duration?: number;
    mimeType?: string;
    title: string;
}

let client: Client | null = null;
let player: DefaultMediaReceiver | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let loading = false;
let isRadioMode = false;
let lastCommandedUri = '';
// Seconds the current stream starts at (a transcode re-sent with a start offset).
let positionOffset = 0;
let lastPosition = 0;
let lastState = '';
let lastAppCommandAt = 0;
let lastVolume = -1;
let lastAppVolumeAt = 0;
let currentItemId: null | number = null;
let nextItemId: null | number = null;
let endedItemId: null | number = null;
let playErrorUri = '';

const castLog = (action: string, err?: unknown) => log.info(`[Cast] ${action}`, err);
const send = (channel: string, ...args: unknown[]) =>
    getMainWindow()?.webContents.send(channel, ...args);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Every Cast request is bounded: a device that never answers must not leave the app waiting.
const CAST_TIMEOUT_MS = 8000;
const call = <T>(fn: (cb: (err: Error | null, res: T) => void) => void, ms = CAST_TIMEOUT_MS) =>
    new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`No answer within ${ms} ms`)), ms);
        fn((err, res) => {
            clearTimeout(timer);
            if (err) reject(err);
            else resolve(res);
        });
    });

function toCastUrl(url: string): string {
    try {
        const parsed = new URL(url);
        // Speed-changed files are served by this computer, not the music server.
        if (parsed.pathname === '/serve-temp') return url;
        parsed.protocol = CAST_MEDIA_ORIGIN.protocol;
        parsed.host = CAST_MEDIA_ORIGIN.host;
        return parsed.toString();
    } catch {
        return url;
    }
}

// Mirrors the engine's isChunkedTranscodeUrl: Jellyfin transcode routes that cannot be seeked.
const isChunkedTranscodeUri = (uri: string) =>
    /[?&]static=false(?:&|$)/.test(uri) || /\/universal\?/.test(uri);

const mapState = (status: CastMediaStatus | null | undefined) => {
    switch (status?.playerState) {
        case 'BUFFERING':
            return 'TRANSITIONING';
        case 'PAUSED':
            return 'PAUSED_PLAYBACK';
        case 'PLAYING':
            return 'PLAYING';
        default:
            return 'STOPPED';
    }
};

function attachPlayer(p: DefaultMediaReceiver) {
    player = p;
    p.on('status', handleStatus);
    p.once('close', () => {
        if (player === p) player = null;
    });
}

// Queries every LAN adapter separately. Without an explicit interface the OS sends the mDNS
// query out whichever adapter it ranks first for multicast, which is often one with no network.
async function discoverDevices(timeoutMs = 4000): Promise<CastDevice[]> {
    const { Bonjour } = await import('bonjour-service');
    return new Promise((resolve) => {
        const found = new Map<string, CastDevice>();
        const ips = getLanInterfaceIps();
        const instances = (ips.length ? ips : [undefined]).map((ip) => {
            // The options go straight to multicast-dns, whose `interface` option is not in
            // bonjour-service's typings.
            const options = (ip ? { interface: ip } : {}) as ConstructorParameters<
                typeof Bonjour
            >[0];
            const bonjour = new Bonjour(options, (err: Error) =>
                castLog(`mDNS error on ${ip ?? 'default interface'}`, err),
            );
            const browser = bonjour.find({ type: 'googlecast' }, (service) => {
                const txt = (service.txt ?? {}) as Record<string, string>;
                const host = service.addresses?.find((a) => a.includes('.'));
                if (!host) return;
                const id = txt.id || service.name;
                const url = `http://${host}:${service.port}`;
                found.set(id, {
                    controlUrl: url,
                    id,
                    location: url,
                    name: txt.fn || service.name,
                    renderingControlUrl: '',
                });
            });
            // Ask again shortly: a device can miss or answer late to the first query.
            setTimeout(() => browser.update(), 1500);
            return { bonjour, browser };
        });
        setTimeout(() => {
            for (const { bonjour, browser } of instances) {
                browser.stop();
                bonjour.destroy();
            }
            castLog(`Searched on ${ips.length ? ips.join(', ') : 'the default interface'}`);
            resolve([...found.values()]);
        }, timeoutMs);
    });
}

async function ensurePlayer(): Promise<DefaultMediaReceiver> {
    if (player) return player;
    const c = client;
    if (!c) throw new Error('Not connected');
    const { DefaultMediaReceiver } = await import('castv2-client');
    if (client !== c) throw new Error('Disconnected');
    const p = await call<DefaultMediaReceiver>((cb) => c.launch(DefaultMediaReceiver, cb), 20000);
    attachPlayer(p);
    return p;
}

// IPv4 addresses of the adapters that can reach a LAN. Link-local 169.254.x addresses belong
// to adapters with no network (disconnected Wi-Fi, Wi-Fi Direct, Bluetooth).
function getLanInterfaceIps(): string[] {
    return Object.values(os.networkInterfaces())
        .flat()
        .filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
        .map((i) => i!.address);
}

function handleReceiverStatus(status: { volume?: CastVolume }) {
    if (typeof status?.volume?.level !== 'number') return;
    const volume = Math.round(status.volume.level * 100);
    if (volume === lastVolume) return;
    lastVolume = volume;
    if (Date.now() - lastAppVolumeAt > 2000) send('renderer-dlna-volume', volume);
}

function handleStatus(status: CastMediaStatus | null) {
    if (!status) return;
    if (!loading && status.currentItemId !== undefined) {
        if (currentItemId !== null && status.currentItemId !== currentItemId) {
            // The receiver moved on to the queued item by itself.
            const gapless = status.currentItemId === nextItemId;
            currentItemId = status.currentItemId;
            nextItemId = null;
            positionOffset = 0;
            if (gapless && !isRadioMode) send('renderer-dlna-track-ended', { gapless: true });
        } else if (currentItemId === null) {
            currentItemId = status.currentItemId;
        }
    }
    if (
        !loading &&
        !isRadioMode &&
        status.playerState === 'IDLE' &&
        status.idleReason === 'FINISHED' &&
        nextItemId === null &&
        currentItemId !== null &&
        endedItemId !== currentItemId
    ) {
        endedItemId = currentItemId;
        send('renderer-dlna-track-ended', { gapless: false });
    }
    // The device accepted the track but could not fetch or decode it. Report it once per track:
    // otherwise playback just stops, and later commands fail because the media session ended.
    if (
        !loading &&
        status.playerState === 'IDLE' &&
        status.idleReason === 'ERROR' &&
        lastCommandedUri &&
        playErrorUri !== lastCommandedUri
    ) {
        playErrorUri = lastCommandedUri;
        let origin = '';
        try {
            origin = new URL(toCastUrl(lastCommandedUri)).origin;
        } catch {
            // Not a URL
        }
        castLog(`The device could not play the track from ${origin}`);
        send('renderer-dlna-toast', {
            message: `The Cast device could not play the track from ${origin}. Check that the device can reach that address and, for HTTPS, that the server's certificate is valid for it.`,
            type: 'error',
        });
    }
    if (status.playerState !== 'IDLE' && typeof status.currentTime === 'number') {
        const speed = getActiveProxyState(lastCommandedUri)?.speed ?? 1;
        lastPosition = status.currentTime * speed + positionOffset;
    }
    const state = mapState(status);
    if (state === lastState || state === 'TRANSITIONING') return;
    lastState = state;
    const fromDevice = !loading && Date.now() - lastAppCommandAt > 2000;
    const stoppedOnDevice = state === 'STOPPED' && status.idleReason === 'CANCELLED';
    if (fromDevice && (state !== 'STOPPED' || stoppedOnDevice)) {
        send('renderer-dlna-transport-state', state);
    }
}

function resetPlaybackState() {
    loading = false;
    lastCommandedUri = '';
    positionOffset = 0;
    lastPosition = 0;
    lastState = '';
    lastVolume = -1;
    currentItemId = null;
    nextItemId = null;
    endedItemId = null;
    playErrorUri = '';
}

function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
        const p = player;
        if (!p || loading) return;
        try {
            handleStatus(await call((cb) => p.getStatus(cb)));
            if (lastState === 'PLAYING' || lastState === 'PAUSED_PLAYBACK') {
                send('renderer-dlna-current-time', lastPosition);
            }
        } catch {
            // Transient; the next poll retries
        }
    }, 1000);
}

async function teardown(stopApp: boolean) {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
    const c = client;
    const p = player;
    client = null;
    player = null;
    isRadioMode = false;
    resetPlaybackState();
    stopCurrentTranscode();
    if (!c) return;
    if (stopApp && p) await call((cb) => c.stop(p, cb)).catch(() => {});
    try {
        c.close();
    } catch {
        // Already closed
    }
}

function toMedia(url: string, metadata: TrackMetadata) {
    return {
        contentId: toCastUrl(url),
        contentType: metadata.mimeType || 'audio/mpeg',
        duration: metadata.duration || undefined,
        metadata: {
            albumName: metadata.albumName,
            artist: metadata.artistName,
            images: metadata.albumArtUrl ? [{ url: toCastUrl(metadata.albumArtUrl) }] : [],
            metadataType: 3, // MUSIC_TRACK
            title: metadata.title,
        },
        streamType: isRadioMode ? 'LIVE' : 'BUFFERED',
    };
}

// Commands on the media session need its id, which castv2-client only learns from a status.
async function withSession(): Promise<DefaultMediaReceiver | null> {
    const p = player;
    if (!p) return null;
    if (!p.media.currentSession) {
        handleStatus(await call<CastMediaStatus | null>((cb) => p.getStatus(cb)));
    }
    return p.media.currentSession ? p : null;
}

ipcMain.handle('dlna-discover', async () => {
    try {
        const devices = await discoverDevices();
        castLog(`Found ${devices.length} device(s)`);
        return devices;
    } catch (err) {
        castLog('Discovery failed', err);
        return [];
    }
});

ipcMain.handle('dlna-connect', async (_event, device: CastDevice) => {
    await teardown(false);
    const { Client, DefaultMediaReceiver } = await import('castv2-client');
    const c = new Client();
    let stage = 'opening the connection';
    try {
        const { hostname, port } = new URL(device.controlUrl);
        castLog(`Connecting to ${device.name} at ${hostname}:${port}`);
        await call<void>((cb) => {
            const onError = (err: Error) => cb(err, undefined);
            c.once('error', onError);
            c.connect({ host: hostname, port: Number(port) || 8009 }, () => {
                c.removeListener('error', onError);
                cb(null, undefined);
            });
        });
        client = c;
        c.on('error', (err) => {
            castLog(`Connection to ${device.name} lost`, err);
            if (client === c) void teardown(false);
        });
        c.on('status', handleReceiverStatus);

        let volume = 50;
        try {
            const v = await call<CastVolume>((cb) => c.getVolume(cb));
            if (typeof v.level === 'number') volume = Math.round(v.level * 100);
            lastVolume = volume;
        } catch (err) {
            castLog('Could not read the device volume, using 50', err);
        }

        // Pick up a media session that is already playing on the device.
        stage = 'listing running apps';
        let status: CastMediaStatus | null = null;
        const sessions = await call<CastSession[]>((cb) => c.getSessions(cb));
        const existing = sessions.find((s) => s.appId === DefaultMediaReceiver.APP_ID);
        if (existing) {
            stage = 'joining the running media app';
            const p = await call<DefaultMediaReceiver>((cb) =>
                c.join(existing, DefaultMediaReceiver, cb),
            );
            attachPlayer(p);
            status = await call<CastMediaStatus | null>((cb) => p.getStatus(cb)).catch((err) => {
                castLog('Could not read the running media status', err);
                return null;
            });
            handleStatus(status);
        }
        startPolling();
        castLog(`Connected to ${device.name}`);

        const result = {
            currentDuration: status?.media?.duration ?? 0,
            currentPosition: status?.currentTime ?? 0,
            currentTransportState: mapState(status),
            currentUri: status?.media?.contentId ?? '',
            nextUri: '',
            success: true,
            volume,
        };
        if (result.currentUri && result.currentTransportState !== 'STOPPED') {
            lastCommandedUri = result.currentUri;
            send('renderer-dlna-connect-playback', {
                duration: result.currentDuration,
                nextUri: '',
                position: result.currentPosition,
                transportState: result.currentTransportState,
                uri: result.currentUri,
            });
        }
        return result;
    } catch (err) {
        castLog(`Failed to connect to ${device.name} while ${stage}`, err);
        await teardown(false);
        try {
            c.close();
        } catch {
            // Never opened
        }
        return { success: false, volume: 50 };
    }
});

ipcMain.handle('dlna-disconnect', async () => {
    await teardown(true);
    return true;
});

ipcMain.handle('dlna-disconnect-passive', async () => {
    await teardown(false);
    return true;
});

// Cast groups are discovered as devices of their own; the Sonos group and speaker
// controls have no Cast equivalent.
ipcMain.handle('dlna-group-add-member', () => ({ success: false }));
ipcMain.handle('dlna-group-remove-member', () => ({ success: false }));
ipcMain.handle('dlna-group-get-state', () => []);
ipcMain.handle('dlna-get-speaker-properties', () => null);

ipcMain.on('dlna-set-radio-mode', (_event, enabled: boolean) => {
    isRadioMode = enabled;
});

ipcMain.on(
    'dlna-play-url',
    async (
        _event,
        data: { metadata: TrackMetadata; positionOffset?: number; seekTo?: number; url: string },
    ) => {
        if (!client) return;
        loading = true;
        lastAppCommandAt = Date.now();
        try {
            const p = await ensurePlayer();
            const speed = getActiveProxyState(data.url)?.speed ?? 1;
            const status = await call<CastMediaStatus>((cb) =>
                p.load(
                    toMedia(data.url, data.metadata),
                    {
                        autoplay: data.metadata.autoPlay !== false,
                        currentTime: (data.seekTo ?? 0) / speed,
                    },
                    cb,
                ),
            );
            // castv2-client only records the media session from broadcasts; a new load has a new one.
            if (status) p.media.currentSession = status;
            lastCommandedUri = data.url;
            positionOffset = data.positionOffset ?? 0;
            lastPosition = (data.seekTo ?? 0) + positionOffset;
            currentItemId = status?.currentItemId ?? null;
            nextItemId = null;
            endedItemId = null;
            castLog(`Playing: ${data.metadata.title}`);
        } catch (err) {
            castLog(`Failed to load ${data.metadata.title}`, err);
        } finally {
            loading = false;
            lastAppCommandAt = Date.now();
        }
    },
);

async function clearNext() {
    while (loading) await sleep(100);
    if (nextItemId === null) return;
    const id = nextItemId;
    nextItemId = null;
    const p = await withSession().catch(() => null);
    // A load that started meanwhile replaces the whole queue, so there is nothing to remove.
    if (!p || loading) return;
    await call((cb) => p.queueRemove([id], {}, cb)).catch((err) =>
        castLog('Failed to clear next track', err),
    );
}

ipcMain.on('dlna-set-next-url', async (_event, data: { metadata: TrackMetadata; url: string }) => {
    await clearNext();
    // A track the device failed to play has no media session left to queue onto.
    if (!data.url || (playErrorUri && playErrorUri === lastCommandedUri)) return;
    const p = await withSession().catch(() => null);
    if (!p) return;
    try {
        const status = await call<CastMediaStatus>((cb) =>
            p.queueInsert(
                [{ autoplay: true, media: toMedia(data.url, data.metadata), preloadTime: 10 }],
                {},
                cb,
            ),
        );
        const ids = (status?.items ?? []).map((i) => i.itemId);
        nextItemId = ids.length
            ? Math.max(...ids)
            : currentItemId !== null
              ? currentItemId + 1
              : null;
        castLog(`Set next track: ${data.metadata.title}`);
    } catch (err) {
        castLog(`Failed to set next track ${data.metadata?.title ?? ''}`, err);
    }
});

ipcMain.on('dlna-clear-next', () => void clearNext());

const mediaCommand = (name: 'pause' | 'play' | 'stop', run?: () => void) => async () => {
    lastAppCommandAt = Date.now();
    run?.();
    const p = await withSession().catch(() => null);
    if (!p) return;
    await call((cb) => p[name](cb)).catch((err) => castLog(`Failed to ${name}`, err));
};

const stopMedia = mediaCommand('stop', () => {
    lastCommandedUri = '';
    nextItemId = null;
});
const pauseMedia = mediaCommand('pause');
ipcMain.on('dlna-play', mediaCommand('play'));
ipcMain.on('dlna-pause', () => (isRadioMode ? stopMedia() : pauseMedia()));
ipcMain.on('dlna-stop', stopMedia);

ipcMain.on('dlna-seek', async (_event, seconds: number) => {
    // The engine re-sends chunked transcodes with an offset instead of seeking them.
    if (isChunkedTranscodeUri(lastCommandedUri)) return;
    lastAppCommandAt = Date.now();
    const p = await withSession().catch(() => null);
    if (!p) return;
    const speed = getActiveProxyState(lastCommandedUri)?.speed ?? 1;
    await call((cb) => p.seek(seconds / speed, cb)).catch((err) =>
        castLog(`Failed to seek to ${seconds}`, err),
    );
});

ipcMain.on('dlna-volume', async (_event, value: number) => {
    const c = client;
    if (!c) return;
    lastAppVolumeAt = Date.now();
    lastVolume = value;
    await call((cb) => c.setVolume({ level: value / 100 }, cb)).catch((err) =>
        castLog(`Failed to set volume to ${value}`, err),
    );
});

ipcMain.on('dlna-mute', async (_event, muted: boolean) => {
    const c = client;
    if (!c) return;
    await call((cb) => c.setVolume({ muted }, cb)).catch((err) =>
        castLog(`Failed to set mute to ${muted}`, err),
    );
});

ipcMain.handle('dlna-get-position', async () => {
    const p = player;
    if (p)
        handleStatus(await call<CastMediaStatus | null>((cb) => p.getStatus(cb)).catch(() => null));
    return lastPosition;
});

// Playback speed: the track is re-encoded at the new speed with FFmpeg into a temp file,
// which a small local HTTP server hands to the Cast device.

let currentFfmpegProcess: ChildProcess | null = null;
let currentTranscodeFile = '';
const servedTempFiles = new Set<string>();
let fileServer: http.Server | null = null;
let fileServerPort = 0;

cleanupTempFiles();

function cleanupTempFiles() {
    try {
        for (const file of readdirSync(os.tmpdir())) {
            if (file.startsWith('cast-speed-') && file.endsWith('.mp3')) {
                unlinkSync(path.join(os.tmpdir(), file));
            }
        }
    } catch (err) {
        castLog('Failed to cleanup temp files', err);
    }
}

async function ensureFileServer() {
    if (fileServer) return;
    fileServer = http.createServer((req, res) => {
        if (
            !req.url?.startsWith('/serve-temp') ||
            (req.method !== 'GET' && req.method !== 'HEAD')
        ) {
            res.writeHead(404);
            res.end();
            return;
        }
        try {
            const filePath = new URLSearchParams(req.url.split('?')[1] ?? '').get('path');
            const resolved = filePath ? path.resolve(filePath) : '';
            if (!resolved || !servedTempFiles.has(resolved)) {
                res.writeHead(403);
                res.end();
                return;
            }
            const size = statSync(resolved).size;
            const range = req.headers.range;
            if (range && req.method === 'GET') {
                const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
                const start = parseInt(startStr, 10);
                const end = endStr ? parseInt(endStr, 10) : size - 1;
                res.writeHead(206, {
                    'Accept-Ranges': 'bytes',
                    'Content-Length': end - start + 1,
                    'Content-Range': `bytes ${start}-${end}/${size}`,
                    'Content-Type': 'audio/mpeg',
                });
                createReadStream(resolved, { end, start }).pipe(res);
                return;
            }
            res.writeHead(200, {
                'Accept-Ranges': 'bytes',
                'Content-Length': size,
                'Content-Type': 'audio/mpeg',
            });
            if (req.method === 'HEAD') {
                res.end();
                return;
            }
            createReadStream(resolved).pipe(res);
        } catch (err) {
            castLog('Temp file serve error', err);
            if (!res.writableEnded) {
                res.writeHead(404);
                res.end();
            }
        }
    });
    await new Promise<void>((resolve) => {
        fileServer!.listen(0, '0.0.0.0', () => {
            const addr = fileServer!.address();
            fileServerPort = typeof addr === 'object' && addr ? addr.port : 0;
            resolve();
        });
    });
}

function getActiveProxyState(uri: string) {
    const match = uri.match(/cast-speed-[^-]+-s([0-9.]+)-p[01]\.mp3/);
    return match ? { speed: parseFloat(match[1]) } : null;
}

function getLanIp(): null | string {
    for (const iface of Object.values(os.networkInterfaces()).flat()) {
        if (iface && iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
    return null;
}

function speedFilePath(data: { preservePitch: boolean; speed: number; url: string }) {
    const id = createHash('md5').update(data.url).digest('hex').substring(0, 16);
    const pp = data.preservePitch ? '1' : '0';
    return path.join(os.tmpdir(), `cast-speed-${id}-s${data.speed}-p${pp}.mp3`);
}

function speedFilter(speed: number, preservePitch: boolean) {
    if (speed === 1) return 'anull';
    if (!preservePitch) {
        return `aresample=44100,asetrate=${Math.round(44100 * speed)},aresample=44100`;
    }
    const parts: string[] = [];
    let remaining = speed;
    while (remaining > 2) {
        parts.push('atempo=2.0');
        remaining /= 2;
    }
    while (remaining < 0.5) {
        parts.push('atempo=0.5');
        remaining /= 0.5;
    }
    parts.push(`atempo=${remaining.toFixed(6)}`);
    return parts.join(',');
}

function stopCurrentTranscode() {
    const wasRunning = currentFfmpegProcess !== null;
    if (currentFfmpegProcess) {
        try {
            currentFfmpegProcess.kill('SIGKILL');
        } catch (err) {
            castLog('Failed to kill ffmpeg', err);
        }
        currentFfmpegProcess = null;
    }
    // A completed file may still be what the device is playing, so only drop a partial one.
    if (currentTranscodeFile && wasRunning) {
        servedTempFiles.delete(path.resolve(currentTranscodeFile));
        try {
            if (existsSync(currentTranscodeFile)) unlinkSync(currentTranscodeFile);
        } catch {
            // File errors
        }
        currentTranscodeFile = '';
    }
}

ipcMain.handle(
    'dlna-prepare-speed-file',
    async (_event, data: { preservePitch: boolean; speed: number; url: string }) => {
        stopCurrentTranscode();
        try {
            execSync('ffmpeg -version', { stdio: 'ignore' });
        } catch {
            send('renderer-dlna-toast', {
                message:
                    'Cast playback speed changes require FFmpeg to be installed and added to PATH.',
                type: 'error',
            });
            return null;
        }
        await ensureFileServer();
        const filePath = speedFilePath(data);
        if (servedTempFiles.has(path.resolve(filePath)) && existsSync(filePath)) return true;
        currentTranscodeFile = filePath;
        const ffmpeg = spawn('ffmpeg', [
            '-loglevel',
            'error',
            '-y',
            '-i',
            data.url,
            '-vn',
            '-af',
            speedFilter(data.speed, data.preservePitch),
            '-map_metadata',
            '0',
            '-f',
            'mp3',
            filePath,
        ]);
        currentFfmpegProcess = ffmpeg;
        ffmpeg.on('error', (err) => {
            castLog('FFmpeg spawn error', err);
            if (currentFfmpegProcess === ffmpeg) currentFfmpegProcess = null;
        });
        ffmpeg.on('close', (code) => {
            if (currentFfmpegProcess === ffmpeg) currentFfmpegProcess = null;
            if (code === 0) servedTempFiles.add(path.resolve(filePath));
            else castLog(`FFmpeg exited with code ${code}`);
        });
        return true;
    },
);

ipcMain.handle(
    'dlna-check-speed-file',
    async (_event, data: { preservePitch: boolean; speed: number; url: string }) => {
        const filePath = path.resolve(speedFilePath(data));
        if (!servedTempFiles.has(filePath) || !existsSync(filePath) || !fileServerPort) {
            return null;
        }
        const lanIp = getLanIp();
        if (!lanIp) return null;
        return `http://${lanIp}:${fileServerPort}/serve-temp?path=${encodeURIComponent(filePath)}`;
    },
);

ipcMain.on('dlna-cancel-speed-file', stopCurrentTranscode);
ipcMain.on('dlna-destroy-speed-proxy', stopCurrentTranscode);
