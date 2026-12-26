import { pacemakerDelay, setPacemaker } from './cover-pacemaker';

import { logger } from '/@/renderer/utils/logger';
import { imageQueue } from '/@/shared/components/image/image-queue';

// Leave room for music playback on grids with many full-resolution MP4s.
const GRID_LIMIT = 6;
const START_GAP_MS = 100;

interface Cover {
    // Plays whenever it can and does not count toward the grid's limit
    eager: boolean;
    loops: number;
    slot: HTMLElement;
    tile: Element | null;
    url: string;
    video?: HTMLVideoElement;
}

// Every mounted cover by the element its video goes into
const covers = new Map<HTMLElement, Cover>();
// Every video that has a source, oldest first. One on loan belongs to no cover.
const videos = new Map<HTMLVideoElement, Cover | undefined>();
const waiting = new Set<Cover>();
let loans = 0;
let nextStart: number | undefined;
let release: number | undefined;

export interface CoverLoan {
    // Hands the video to the cover mounted on `slot`, or drops it if there is none for it
    end: (slot?: HTMLElement) => void;
    // Missing if the cover was not playing
    video?: HTMLVideoElement;
}

// Lends out a playing video so that it can move on screen without starting over. Until every loan
// has ended, all other videos stand still and no new one starts. So does this one if it `isPaused`.
export function borrowCover(
    slot: HTMLElement | null,
    host: HTMLElement,
    isPaused = false,
): CoverLoan {
    loans++;
    const taken = slot && takeVideo(slot, host, isPaused);
    videos.forEach((owner, other) => owner && other.pause());
    let ended = false;
    return {
        end: (target) => {
            if (ended) return;
            ended = true;
            loans--;
            if (taken) returnVideo(taken.video, taken.url, target);
            updatePacemaker();
            // Nothing else may cost time in the frame it lands in
            scheduleNext(START_GAP_MS);
        },
        video: taken?.video,
    };
}

export function mountCover(slot: HTMLElement, url: string, eager: boolean) {
    const tile = eager ? null : (slot.closest('a') ?? slot.parentElement);
    const cover: Cover = { eager, loops: 0, slot, tile, url };
    covers.set(slot, cover);
    let hoverTimer: number;

    const prioritize = () => {
        if (!waiting.has(cover) || isHeld() || !isInFront(cover)) return;
        const delay = isTooSoon() ? START_GAP_MS : startDelay();
        if (delay) {
            hoverTimer = window.setTimeout(prioritize, delay);
            return;
        }
        const grid = playingInGrid();
        if (grid.length >= GRID_LIMIT) requeue(grid[0]);
        start(cover);
    };
    const cancelHover = () => window.clearTimeout(hoverTimer);
    const hover = () => {
        cancelHover();
        hoverTimer = window.setTimeout(prioritize, 120);
    };
    const enqueue = () => {
        // It may have been handed a borrowed video by now
        if (cover.video) return;
        waiting.add(cover);
        startNext();
        if (waiting.has(cover) && tile?.matches(':hover')) hover();
    };
    tile?.addEventListener('pointerenter', hover);
    tile?.addEventListener('pointerleave', cancelHover);
    // Skip media setup for tiles that scroll past quickly.
    const timer = eager ? undefined : window.setTimeout(enqueue, 150);
    if (eager) enqueue();

    return () => {
        window.clearTimeout(timer);
        cancelHover();
        tile?.removeEventListener('pointerenter', hover);
        tile?.removeEventListener('pointerleave', cancelHover);
        covers.delete(slot);
        stop(cover);
    };
}

// Call when pages have moved to the front or the back. Covers in the back keep their video, paused.
export function updateCovers() {
    videos.forEach((cover, video) => {
        if (cover && !isInFront(cover)) video.pause();
    });
    trimGrid();
    updatePacemaker();
    startNext();
}

function returnVideo(video: HTMLVideoElement, url: string, target?: HTMLElement) {
    const next = target && covers.get(target);
    const fits = next?.url === url && next.slot.isConnected;
    if (!fits || !video.isConnected || video.error) {
        unload(video);
        return;
    }
    // It may have started one of its own, but the one on screen goes on
    if (next.video) unload(next.video);
    waiting.delete(next);
    next.loops = 0;
    next.video = video;
    videos.set(video, next);
    move(video, next.slot);
    next.slot.dataset.playing = 'true';
    if (loans || !isInFront(next)) video.pause();
    trimGrid(next);
}

function takeVideo(slot: HTMLElement, host: HTMLElement, isPaused: boolean) {
    const cover = covers.get(slot);
    const video = cover?.video;
    if (!video || !slot.dataset.playing || !('moveBefore' in host)) return undefined;
    if (!video.isConnected || !host.isConnected) return undefined;

    move(video, host);
    cover.video = undefined;
    delete slot.dataset.playing;
    waiting.add(cover);
    videos.set(video, undefined);
    if (isPaused) video.pause();
    // It stands still if another one was already on loan
    else if (video.paused) void video.play().catch(() => undefined);
    return { url: cover.url, video };
}

document.addEventListener('visibilitychange', () => {
    window.clearTimeout(release);
    if (document.hidden) {
        videos.forEach((_, video) => video.pause());
        // Keep a quick tab switch seamless, but release decoders when minimized.
        release = window.setTimeout(() => {
            videos.forEach((cover) => cover && requeue(cover));
        }, 15000);
    } else {
        startNext();
    }
});

// PageStack makes every page inert except the current one
const isInFront = (cover: Cover) => !cover.slot.closest('[inert]');

const isHeld = () => document.hidden || loans > 0;

// A video is several megabytes, too much for a tile that may be about to leave, or while there are
// tiles without any cover
const isTooSoon = () => imageQueue.isScrolling() || imageQueue.isBusy();

// moveBefore keeps the video playing, where any other way to move it starts it over
function move(video: HTMLVideoElement, parent: HTMLElement) {
    (parent as HTMLElement & { moveBefore: (node: Node, child: Node | null) => void }).moveBefore(
        video,
        null,
    );
}

const playingInGrid = () =>
    [...videos.values()].filter(
        (cover): cover is Cover => !!cover && !cover.eager && isInFront(cover),
    );

// Native loop playback seeks to the beginning. Reuse the decoder for at least two loops and leave
// the cover under the pointer uninterrupted.
function onLoop(cover: Cover) {
    cover.loops++;
    if (
        cover.loops >= 2 &&
        !cover.eager &&
        !isHeld() &&
        [...waiting].some(isInFront) &&
        nextStart === undefined &&
        playingInGrid().length >= GRID_LIMIT &&
        !cover.tile?.matches(':hover')
    ) {
        requeue(cover);
        startNext();
    }
}

function play(cover: Cover, video: HTMLVideoElement) {
    void video.play().catch(() => {
        if (!isHeld() && isInFront(cover) && video.paused && cover.video === video) stop(cover);
    });
}

function requeue(cover: Cover) {
    stop(cover);
    waiting.add(cover);
}

function scheduleNext(delay: number) {
    window.clearTimeout(nextStart);
    nextStart = window.setTimeout(() => {
        nextStart = undefined;
        startNext();
    }, delay);
}

function start(cover: Cover) {
    const video = document.createElement('video');
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.addEventListener('playing', () => {
        const owner = videos.get(video);
        if (owner) owner.slot.dataset.playing = 'true';
    });
    video.addEventListener('seeked', () => {
        const owner = videos.get(video);
        if (owner) onLoop(owner);
    });
    video.addEventListener('error', () => {
        const owner = videos.get(video);
        logger.debug('Animated cover unavailable', { code: video.error?.code });
        if (owner) stop(owner);
    });
    video.src = cover.url;
    waiting.delete(cover);
    cover.loops = 0;
    cover.video = video;
    videos.set(video, cover);
    cover.slot.append(video);
    play(cover, video);
    updatePacemaker();
}

// A second video slows the whole window down unless the pacemaker is already up to speed
const startDelay = () => ([...videos.keys()].some((video) => !video.paused) ? pacemakerDelay() : 0);

// Resumes or starts one video at a time, so that a page full of them does not wake every decoder
// in the same frame
function startNext() {
    if (nextStart !== undefined || isHeld()) return;
    for (const [video, cover] of videos) {
        if (!cover || !video.paused || !isInFront(cover)) continue;
        const delay = startDelay();
        if (!delay) play(cover, video);
        scheduleNext(delay || START_GAP_MS);
        return;
    }
    const queue = [...waiting].filter(isInFront);
    const next =
        queue.find((cover) => cover.eager) ??
        (playingInGrid().length < GRID_LIMIT ? queue[0] : undefined);
    if (!next) return;
    if (!next.eager && isTooSoon()) {
        scheduleNext(START_GAP_MS);
        return;
    }
    const delay = startDelay();
    if (!delay) start(next);
    scheduleNext(delay || START_GAP_MS);
}

function stop(cover: Cover) {
    waiting.delete(cover);
    if (!cover.video) return;
    unload(cover.video);
    cover.video = undefined;
    delete cover.slot.dataset.playing;
    queueMicrotask(startNext);
}

// A returned video can be one too many
function trimGrid(keep?: Cover) {
    const grid = playingInGrid();
    const spare = grid.filter((cover) => cover !== keep);
    spare.slice(0, Math.max(0, grid.length - GRID_LIMIT)).forEach(requeue);
}

function unload(video: HTMLVideoElement) {
    videos.delete(video);
    // Frees the decoder now instead of at the next garbage collection
    video.removeAttribute('src');
    video.load();
    video.remove();
    updatePacemaker();
}

// Covers behind the page in front stand still, so they do not need it
const updatePacemaker = () =>
    setPacemaker([...videos.values()].some((cover) => !cover || isInFront(cover)));
