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
import { app, ipcMain, net } from 'electron';
import { existsSync, readdirSync, unlinkSync } from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';

import { getMainWindow } from '../../../index';
import { createCastSpectrum } from './cast-spectrum';
import { createMediaServer, OPUS_FILE_PREFIX } from './media-server';
import { probe, transcodeToOpus } from './opus-file';

import log from '/@/main/logger';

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
// This computer's address on the network the connected speaker is in.
let localAddress = '';
let player: DefaultMediaReceiver | null = null;
let pollTimer: NodeJS.Timeout | null = null;
// The loads the speaker has not answered yet, and the one that is still being prepared for it.
const loads = new Set<number>();
let preparingLoad = 0;
let waitingForLoads: (() => void)[] = [];
let isRadioMode = false;
let lastCommandedUri = '';
// Still the previous track while the speaker loads the one it was last told to play.
let loadedUri = '';
let lastPosition = 0;
let lastState = '';
let lastAppCommandAt = 0;
let lastVolume = -1;
let lastAppVolumeAt = 0;
let currentItemId: null | number = null;
let nextItemId: null | number = null;
let nextUri = '';
// Counted up by whatever makes a load or queued track that is still being prepared obsolete.
let loadRequest = 0;
let nextRequest = 0;
let endedItemId: null | number = null;
let playErrorUri = '';

const castLog = (action: string, err?: unknown) => log.info(`[Cast] ${action}`, err);
const send = (channel: string, ...args: unknown[]) =>
    getMainWindow()?.webContents.send(channel, ...args);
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

// Finished files with a changed playback speed, the only local files speakers can get.
const servedTempFiles = new Set<string>();
// net.fetch trusts the same certificates as the rest of the app.
const mediaServer = createMediaServer({
    canServeFile: (file) => servedTempFiles.has(file),
    fetch: (url, init) => net.fetch(url, init),
    onError: castLog,
    probe,
    transcode: transcodeToOpus,
});

const spectrum = createCastSpectrum({
    onError: castLog,
    send: (db) => send('player-spectrum', db),
});
let spectrumVisible = false;
// Where the speaker was in the file at performance.now() = 0, while it is playing.
let speakerOrigin: number | undefined;

function followSpeaker(status?: CastMediaStatus) {
    speakerOrigin =
        status?.playerState === 'PLAYING' && typeof status.currentTime === 'number'
            ? status.currentTime - performance.now() / 1000
            : undefined;
    updateSpectrum();
}

function updateSpectrum() {
    const show =
        spectrumVisible &&
        speakerOrigin !== undefined &&
        lastCommandedUri &&
        !isRadioMode &&
        getMainWindow()?.isFocused();
    spectrum.follow(
        show
            ? {
                  seconds: Math.max(0, speakerOrigin! + performance.now() / 1000),
                  url: mediaServer.originalUrl(lastCommandedUri),
              }
            : undefined,
    );
}

ipcMain.on('player-spectrum-visible', (event, visible: boolean) => {
    if (event.sender !== getMainWindow()?.webContents) return;
    spectrumVisible = visible === true;
    updateSpectrum();
});
app.on('browser-window-focus', updateSpectrum);
app.on('browser-window-blur', updateSpectrum);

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
        if (player !== p) return;
        player = null;
        followSpeaker();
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
    if (!loads.size && status.currentItemId !== undefined) {
        if (currentItemId !== null && status.currentItemId !== currentItemId) {
            // The receiver moved on to the queued item by itself.
            const gapless = status.currentItemId === nextItemId;
            currentItemId = status.currentItemId;
            nextItemId = null;
            if (gapless) lastCommandedUri = loadedUri = nextUri;
            if (gapless && !isRadioMode) send('renderer-dlna-track-ended', { gapless: true });
        } else if (currentItemId === null) {
            currentItemId = status.currentItemId;
        }
    }
    if (
        !loads.size &&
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
        !loads.size &&
        status.playerState === 'IDLE' &&
        status.idleReason === 'ERROR' &&
        lastCommandedUri
    ) {
        reportPlayError(lastCommandedUri);
    }
    if (status.playerState !== 'IDLE' && typeof status.currentTime === 'number') {
        const speed = getActiveProxyState(lastCommandedUri)?.speed ?? 1;
        lastPosition = status.currentTime * speed;
    }
    if (!loads.size) followSpeaker(status);
    const state = mapState(status);
    if (state === lastState || state === 'TRANSITIONING') return;
    lastState = state;
    const fromDevice = !loads.size && Date.now() - lastAppCommandAt > 2000;
    const stoppedOnDevice = state === 'STOPPED' && status.idleReason === 'CANCELLED';
    if (fromDevice && (state !== 'STOPPED' || stoppedOnDevice)) {
        send('renderer-dlna-transport-state', state);
    }
}

function reportPlayError(uri: string) {
    if (playErrorUri === uri) return;
    playErrorUri = uri;
    const { origin } = new URL(mediaServer.urlFor(uri, localAddress));
    const message = mediaServer.wasRequested(uri)
        ? `The Cast device could not play the track.${mediaServer.isFfmpegMissing() ? ' If FFmpeg is installed and added to PATH, Feishin can convert it.' : ''}`
        : `The Cast device could not reach Feishin at ${origin}. Check that the firewall on this computer allows incoming connections to Feishin.`;
    castLog(message);
    send('renderer-dlna-toast', { message, type: 'error' });
}

// Speakers may come back for any part of the tracks they know of.
const removeOldTracks = () => mediaServer.keepOnly([loadedUri, lastCommandedUri, nextUri]);

// The type the speaker gets the track in. Radio has no end, so it is passed on as it is.
const prepareTrack = async (url: string, metadata: TrackMetadata) =>
    isRadioMode || url.startsWith('file:')
        ? metadata
        : { ...metadata, mimeType: (await mediaServer.prepare(url)) ?? metadata.mimeType };

// Makes the loads so far out of date. The speaker still has to answer those it has got, but one
// that is being prepared is not going to reach it.
function dropLoads() {
    loadRequest++;
    endLoad(preparingLoad);
}

function endLoad(request: number) {
    loads.delete(request);
    if (loads.size) return;
    // In the order they came, so that the last command wins.
    for (const resume of waitingForLoads) resume();
    waitingForLoads = [];
}

// For commands from the user: a track that is still loading is the one they mean. If yet another
// one is loaded in the meantime, the command is out of date.
async function loadedSession() {
    const request = loadRequest;
    await loadsDone();
    return request === loadRequest ? withSession().catch(() => null) : null;
}

async function loadsDone() {
    while (loads.size) await new Promise<void>((resolve) => waitingForLoads.push(resolve));
}

function resetPlaybackState() {
    dropLoads();
    nextRequest++;
    for (const request of loads) endLoad(request);
    lastCommandedUri = '';
    loadedUri = '';
    lastPosition = 0;
    lastState = '';
    lastVolume = -1;
    currentItemId = null;
    nextItemId = null;
    nextUri = '';
    endedItemId = null;
    playErrorUri = '';
    followSpeaker();
}

function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
        const p = player;
        if (!p || loads.size) return;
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
    if (stopApp) removeOldTracks();
    try {
        c.close();
    } catch {
        // Already closed
    }
}

function toMedia(url: string, metadata: TrackMetadata) {
    return {
        contentId: mediaServer.urlFor(url, localAddress),
        contentType: metadata.mimeType || 'audio/mpeg',
        duration: metadata.duration || undefined,
        metadata: {
            albumName: metadata.albumName,
            artist: metadata.artistName,
            images: metadata.albumArtUrl
                ? [{ url: mediaServer.urlFor(metadata.albumArtUrl, localAddress) }]
                : [],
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
        await mediaServer.listen();
        castLog(`Connecting to ${device.name} at ${hostname}:${port}`);
        await call<void>((cb) => {
            const onError = (err: Error) => cb(err, undefined);
            c.once('error', onError);
            c.connect({ host: hostname, port: Number(port) || 8009 }, () => {
                c.removeListener('error', onError);
                cb(null, undefined);
            });
        });
        localAddress = c.client.socket?.localAddress ?? '';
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

        // The renderer finds the song by the address it knows, not by the one on this server.
        const uri = status?.media?.contentId ?? '';
        const result = {
            currentDuration: status?.media?.duration ?? 0,
            currentPosition: status?.currentTime ?? 0,
            currentTransportState: mapState(status),
            currentUri: mediaServer.sourceOf(uri) ?? uri,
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
    async (_event, data: { metadata: TrackMetadata; seekTo?: number; url: string }) => {
        if (!client) return;
        lastAppCommandAt = Date.now();
        // Already set now, so that an error that comes after a failed load is put down to it.
        lastCommandedUri = data.url;
        playErrorUri = '';
        nextUri = '';
        nextRequest++;
        dropLoads();
        followSpeaker();
        const request = (preparingLoad = loadRequest);
        loads.add(request);
        try {
            const [metadata, p] = await Promise.all([
                prepareTrack(data.url, data.metadata),
                ensurePlayer(),
            ]);
            if (request !== loadRequest) return;
            preparingLoad = 0;
            const speed = getActiveProxyState(data.url)?.speed ?? 1;
            const status = await call<CastMediaStatus>((cb) =>
                p.load(
                    toMedia(data.url, metadata),
                    {
                        autoplay: data.metadata.autoPlay !== false,
                        currentTime: (data.seekTo ?? 0) / speed,
                    },
                    cb,
                ),
            );
            // castv2-client only records the media session from broadcasts; a new load has a new one.
            if (status) p.media.currentSession = status;
            if (request !== loadRequest) return;
            loadedUri = data.url;
            removeOldTracks();
            lastPosition = data.seekTo ?? 0;
            currentItemId = status?.currentItemId ?? null;
            nextItemId = null;
            endedItemId = null;
            followSpeaker(status);
            castLog(`Playing: ${data.metadata.title}`);
        } catch (err) {
            castLog(`Failed to load ${data.metadata.title}`, err);
            // The device's answer when it can't fetch or decode the track. A newer load cancels
            // this one with another message.
            if (request === loadRequest && (err as Error).message === 'Load failed') {
                reportPlayError(data.url);
            }
        } finally {
            endLoad(request);
            lastAppCommandAt = Date.now();
        }
    },
);

async function clearNext() {
    await loadsDone();
    if (nextItemId === null) return;
    const id = nextItemId;
    nextItemId = null;
    const p = await withSession().catch(() => null);
    // A load that started meanwhile replaces the whole queue, so there is nothing to remove.
    if (!p || loads.size) return;
    await call((cb) => p.queueRemove([id], {}, cb)).catch((err) =>
        castLog('Failed to clear next track', err),
    );
}

ipcMain.on('dlna-set-next-url', async (_event, data: { metadata: TrackMetadata; url: string }) => {
    const request = ++nextRequest;
    await clearNext();
    // A track the device failed to play has no media session left to queue onto.
    if (!data.url || (playErrorUri && playErrorUri === lastCommandedUri)) return;
    if (request !== nextRequest) return;
    nextUri = data.url;
    const metadata = await prepareTrack(data.url, data.metadata);
    const p = await withSession().catch(() => null);
    if (!p || request !== nextRequest) return;
    removeOldTracks();
    try {
        const status = await call<CastMediaStatus>((cb) =>
            p.queueInsert(
                [{ autoplay: true, media: toMedia(data.url, metadata), preloadTime: 10 }],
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

ipcMain.on('dlna-clear-next', () => {
    nextRequest++;
    void clearNext();
});

const mediaCommand = (name: 'pause' | 'play' | 'stop', run?: () => void) => async () => {
    lastAppCommandAt = Date.now();
    run?.();
    const p = await loadedSession();
    if (!p) return;
    await call((cb) => p[name](cb)).catch((err) => castLog(`Failed to ${name}`, err));
};

const stopMedia = mediaCommand('stop', () => {
    dropLoads();
    followSpeaker();
    nextRequest++;
    lastCommandedUri = '';
    loadedUri = '';
    nextItemId = null;
    nextUri = '';
});
const pauseMedia = mediaCommand('pause');
ipcMain.on('dlna-play', mediaCommand('play'));
ipcMain.on('dlna-pause', () => (isRadioMode ? stopMedia() : pauseMedia()));
ipcMain.on('dlna-stop', async () => {
    await stopMedia();
    removeOldTracks();
});

ipcMain.on('dlna-seek', async (_event, seconds: number) => {
    lastAppCommandAt = Date.now();
    const p = await loadedSession();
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
// which the media server hands to the Cast device.

let currentFfmpegProcess: ChildProcess | null = null;
let currentTranscodeFile = '';

cleanupTempFiles();

function cleanupTempFiles() {
    try {
        for (const file of readdirSync(os.tmpdir())) {
            if (/^cast-speed-.*\.mp3$/.test(file) || file.startsWith(OPUS_FILE_PREFIX)) {
                unlinkSync(path.join(os.tmpdir(), file));
            }
        }
    } catch (err) {
        castLog('Failed to cleanup temp files', err);
    }
}

function getActiveProxyState(uri: string) {
    const match = uri.match(/cast-speed-[^-]+-s([0-9.]+)-p[01]\.mp3/);
    return match ? { speed: parseFloat(match[1]) } : null;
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
        if (!servedTempFiles.has(filePath) || !existsSync(filePath)) return null;
        return pathToFileURL(filePath).href;
    },
);

ipcMain.on('dlna-cancel-speed-file', stopCurrentTranscode);
ipcMain.on('dlna-destroy-speed-proxy', stopCurrentTranscode);
