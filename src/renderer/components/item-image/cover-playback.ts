// Leave room for music playback on grids with many full-resolution MP4s.
const GRID_LIMIT = 6;
const active = new Set<HTMLVideoElement>();
const waiting = new Map<HTMLVideoElement, string>();

export function mountCover(video: HTMLVideoElement, url: string, immediate: boolean) {
    const tile = immediate ? null : video.parentElement;
    let timer: number;

    const prioritize = () => {
        if (!waiting.delete(video)) return;
        const oldest = active.values().next().value;
        if (oldest && active.size >= GRID_LIMIT) {
            requeue(oldest);
        }
        active.add(video);
        video.src = url;
    };
    // Native loop playback seeks to the beginning. Give waiting tiles a turn
    // between loops, leaving the cover under the pointer uninterrupted.
    const loop = () => {
        if (waiting.size && active.has(video) && !tile?.matches(':hover')) {
            requeue(video);
            startNext();
        }
    };
    const update = () => {
        window.clearTimeout(timer);
        if (document.hidden) {
            waiting.delete(video);
            video.pause();
        } else if (video.hasAttribute('src')) {
            void video.play().catch(() => {
                // A blocked resume should reveal the still cover.
                if (video.paused) delete video.dataset.playing;
            });
        } else if (immediate) {
            video.src = url;
        } else {
            // Skip covers passing through the viewport during fast scrolling.
            timer = window.setTimeout(() => {
                waiting.set(video, url);
                if (tile?.matches(':hover')) prioritize();
                else startNext();
            }, 150);
        }
    };
    const cleanup = () => {
        window.clearTimeout(timer);
        document.removeEventListener('visibilitychange', update);
        tile?.removeEventListener('pointerenter', prioritize);
        video.removeEventListener('seeked', loop);
        video.removeEventListener('error', cleanup);
        waiting.delete(video);
        if (video.hasAttribute('src')) unload(video);
        if (active.delete(video)) queueMicrotask(startNext);
    };
    document.addEventListener('visibilitychange', update);
    tile?.addEventListener('pointerenter', prioritize);
    video.addEventListener('seeked', loop);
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
    if (document.hidden || active.size >= GRID_LIMIT) return;
    const next = waiting.entries().next().value;
    if (!next) return;
    const [video, url] = next;
    waiting.delete(video);
    active.add(video);
    video.src = url;
}

function unload(video: HTMLVideoElement) {
    delete video.dataset.playing;
    video.removeAttribute('src');
    video.load();
}
