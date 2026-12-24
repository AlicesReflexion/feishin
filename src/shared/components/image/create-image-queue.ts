import type { ImageRequest } from '/@/shared/types/domain-types';

// Decides when a cover may be asked for. The browser opens six connections to a server and a small
// server finishes every cover it has started, so covers nobody stops at would hold up the lists,
// the albums and the covers that are looked at.

// Leaves connections, and time on the server, for everything that is not a cover
const LIMIT = 4;
// How long a cover has to stay on screen before it is asked for in the middle of a scroll
const DWELL_MS = 120;
const SCROLL_END_MS = 100;
// Until a cover that gets no answer gives up its turn
const PATIENCE_MS = 10_000;

// Bounded (FIFO, Set keeps insertion order) so long sessions cannot grow it without limit
const MAX_LOADED = 2000;

// Calls `done` once, whether it worked or not
export type LoadImage = (url: string, done: (isLoaded: boolean) => void) => void;

interface Waiting {
    onStart: Set<() => void>;
    origin: string;
    request: ImageRequest;
    since: number;
}

export function createImageQueue(load: LoadImage) {
    const loaded = new Set<string>();
    // By URL, in the order they came on screen
    const waiting = new Map<string, Waiting>();
    const loading = new Set<string>();
    // How many load from each server, so that a slow one holds up only its own
    const busy = new Map<string, number>();
    let scrolledAt = -Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const remember = (cacheKey: string) => {
        loaded.delete(cacheKey);
        loaded.add(cacheKey);
        if (loaded.size > MAX_LOADED) loaded.delete(loaded.values().next().value as string);
    };

    const start = ({ onStart, origin, request }: Waiting) => {
        const { cacheKey, url } = request;
        waiting.delete(url);
        loading.add(url);
        busy.set(origin, (busy.get(origin) ?? 0) + 1);
        let isReleased = false;
        const release = () => {
            if (isReleased) return;
            isReleased = true;
            clearTimeout(patience);
            loading.delete(url);
            busy.set(origin, busy.get(origin)! - 1);
            next();
        };
        const patience = setTimeout(release, PATIENCE_MS);
        load(url, (isLoaded) => {
            if (isLoaded) remember(cacheKey);
            release();
        });
        onStart.forEach((listener) => listener());
    };

    const next = () => {
        clearTimeout(timer);
        timer = undefined;
        const now = Date.now();
        const isScrolling = now - scrolledAt < SCROLL_END_MS;
        let wait = Infinity;
        for (const entry of [...waiting.values()]) {
            if ((busy.get(entry.origin) ?? 0) >= LIMIT) continue;
            const left = isScrolling ? entry.since + DWELL_MS - now : 0;
            if (left > 0) wait = Math.min(wait, left, scrolledAt + SCROLL_END_MS - now);
            else start(entry);
        }
        if (wait < Infinity) timer = setTimeout(next, wait);
    };

    // Lets every cover that comes on screen in the same task get in line first
    const schedule = () => {
        timer ??= setTimeout(next, 0);
    };

    return {
        isLoaded: (cacheKey: string) => loaded.has(cacheKey),
        onScroll: () => {
            scrolledAt = Date.now();
        },
        remember,
        // Calls `onStart` when the image may be shown. Returns a function that takes it out of the
        // line. An image that has started is loaded to its end, as the server would do so anyway.
        request: (request: ImageRequest, onStart: () => void) => {
            const { url } = request;
            if (loading.has(url)) {
                onStart();
                return () => undefined;
            }
            let entry = waiting.get(url);
            if (!entry) {
                const { origin } = new URL(url);
                entry = { onStart: new Set(), origin, request, since: Date.now() };
                waiting.set(url, entry);
            }
            const { onStart: listeners } = entry;
            listeners.add(onStart);
            schedule();
            return () => {
                listeners.delete(onStart);
                if (!listeners.size && waiting.get(url)?.onStart === listeners) waiting.delete(url);
            };
        },
    };
}
