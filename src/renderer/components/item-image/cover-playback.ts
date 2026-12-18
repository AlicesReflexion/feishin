// Leave room for music playback on grids with many full-resolution MP4s.
const GRID_LIMIT = 6;
const active = new Set<HTMLVideoElement>();
const waiting = new Map<HTMLVideoElement, string>();
let nextStart: number | undefined;

export function mountCover(video: HTMLVideoElement, url: string, immediate: boolean) {
    const tile = immediate ? null : (video.closest('a') ?? video.parentElement);
    let timer: number;
    let hoverTimer: number;

    const prioritize = () => {
        if (!waiting.delete(video)) return;
        const oldest = active.values().next().value;
        if (oldest && active.size >= GRID_LIMIT) {
            requeue(oldest);
        }
        active.add(video);
        video.src = url;
    };
    const cancelHover = () => window.clearTimeout(hoverTimer);
    const hover = () => {
        cancelHover();
        hoverTimer = window.setTimeout(prioritize, 120);
    };
    // Native loop playback seeks to the beginning. Give waiting tiles a turn
    // between loops, leaving the cover under the pointer uninterrupted.
    const loop = () => {
        if (
            waiting.size &&
            active.size === GRID_LIMIT &&
            nextStart === undefined &&
            active.has(video) &&
            !tile?.matches(':hover')
        ) {
            requeue(video);
            startNext();
        }
    };
    const update = () => {
        window.clearTimeout(timer);
        if (document.hidden) {
            cancelHover();
            waiting.delete(video);
            if (!video.hasAttribute('src')) return;
            video.pause();
            // Keep a quick tab switch seamless, but release decoders when minimized.
            timer = window.setTimeout(() => {
                active.delete(video);
                if (video.hasAttribute('src')) unload(video);
            }, 15000);
        } else if (video.hasAttribute('src')) {
            void video.play().catch(() => {
                if (!document.hidden && video.paused && video.hasAttribute('src')) cleanup();
            });
        } else if (immediate) {
            video.src = url;
        } else {
            // Skip covers passing through the viewport during fast scrolling.
            timer = window.setTimeout(() => {
                waiting.set(video, url);
                startNext();
                if (waiting.has(video) && tile?.matches(':hover')) hover();
            }, 150);
        }
    };
    const cleanup = () => {
        window.clearTimeout(timer);
        cancelHover();
        document.removeEventListener('visibilitychange', update);
        tile?.removeEventListener('pointerenter', hover);
        tile?.removeEventListener('pointerleave', cancelHover);
        video.removeEventListener('seeked', loop);
        video.removeEventListener('error', cleanup);
        waiting.delete(video);
        if (video.hasAttribute('src')) unload(video);
        if (active.delete(video)) queueMicrotask(startNext);
    };
    document.addEventListener('visibilitychange', update);
    tile?.addEventListener('pointerenter', hover);
    tile?.addEventListener('pointerleave', cancelHover);
    if (!immediate) video.addEventListener('seeked', loop);
    video.addEventListener('error', cleanup);
    update();
    return cleanup;
}

function requeue(video: HTMLVideoElement) {
    active.delete(video);
    waiting.set(video, video.src);
    unload(video);
}

function startNext() {
    if (nextStart !== undefined || document.hidden || active.size >= GRID_LIMIT) return;
    const next = waiting.entries().next().value;
    if (!next) return;
    const [video, url] = next;
    waiting.delete(video);
    active.add(video);
    video.src = url;
    // Spread decoder startup across frames when a new grid comes into view.
    nextStart = window.setTimeout(() => {
        nextStart = undefined;
        startNext();
    }, 100);
}

function unload(video: HTMLVideoElement) {
    delete video.dataset.playing;
    video.removeAttribute('src');
    video.load();
}
