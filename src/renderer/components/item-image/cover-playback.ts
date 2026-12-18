// Leave room for music playback on grids with many full-resolution MP4s.
const GRID_LIMIT = 6;
const active = new Map<HTMLVideoElement, number>();
const waiting = new Map<HTMLVideoElement, string>();
let nextStart: number | undefined;

export function mountCover(video: HTMLVideoElement, url: string, immediate: boolean) {
    if (immediate) return connectCover(video, url, true);

    // Skip event listeners and media setup for tiles that scroll past quickly.
    let disconnect: (() => void) | undefined;
    const timer = window.setTimeout(() => {
        disconnect = connectCover(video, url, false);
    }, 150);
    return () => {
        window.clearTimeout(timer);
        disconnect?.();
    };
}

function connectCover(video: HTMLVideoElement, url: string, immediate: boolean) {
    const tile = immediate ? null : (video.closest('a') ?? video.parentElement);
    let timer: number;
    let hoverTimer: number;

    const prioritize = () => {
        if (!waiting.delete(video)) return;
        const oldest = active.keys().next().value;
        if (oldest && active.size >= GRID_LIMIT) {
            requeue(oldest);
        }
        active.set(video, 0);
        video.src = url;
    };
    const cancelHover = () => window.clearTimeout(hoverTimer);
    const hover = () => {
        cancelHover();
        hoverTimer = window.setTimeout(prioritize, 120);
    };
    // Native loop playback seeks to the beginning. Reuse the decoder for at
    // least two loops and leave the cover under the pointer uninterrupted.
    const loop = () => {
        const completed = active.get(video);
        if (completed === undefined) return;
        active.set(video, completed + 1);
        if (
            completed + 1 >= 2 &&
            waiting.size &&
            active.size === GRID_LIMIT &&
            nextStart === undefined &&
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
            waiting.set(video, url);
            startNext();
            if (waiting.has(video) && tile?.matches(':hover')) hover();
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
    active.set(video, 0);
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
