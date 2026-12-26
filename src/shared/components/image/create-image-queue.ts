// Decides when a cover may be asked for. The browser opens six connections to a server and a small
// server finishes every cover it has started, so covers nobody stops at would hold up the lists,
// the albums and the covers that are looked at.

// Leaves connections, and time on the server, for everything that is not a cover
const LIMIT = 4;
// How long a cover has to stay on screen before it is asked for in the middle of a scroll. Shorter
// than that, it would be gone again by the time a small server has made it.
const DWELL_MS = 300;
// The steps of a mouse wheel can be more than 100 ms apart
const SCROLL_END_MS = 150;
// How long four covers without an answer hold up the others. One more may load after that, which
// still leaves a connection free.
const PATIENCE_MS = 10_000;

// Bounded (FIFO, Set keeps insertion order) so long sessions cannot grow it without limit
const MAX_LOADED = 2000;

export interface ImageListener {
    // Whether the image is on the page in front
    isActive: () => boolean;
    // It is not on screen yet, but may be soon. It goes after everything that is.
    isAhead?: boolean;
    // It may be shown now
    onStart: () => void;
}

// Calls `done` once, whether it worked or not
export type LoadImage = (url: string, done: (isLoaded: boolean) => void) => void;

interface Server {
    late: number;
    loading: number;
}

interface Waiting {
    listeners: Set<ImageListener>;
    server: Server;
    since: number;
    url: string;
}

export function createImageQueue(load: LoadImage) {
    // By URL, as the browser has to fetch a cover again once its URL has changed
    const loaded = new Set<string>();
    // By URL, in the order they came on screen
    const waiting = new Map<string, Waiting>();
    const loading = new Set<string>();
    // Those of them that were on screen when they started, until they take too long
    const urgent = new Set<string>();
    // By origin, so that a slow server holds up only its own covers
    const servers = new Map<string, Server>();
    let scrolledAt = -Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const remember = (url: string) => {
        loaded.delete(url);
        loaded.add(url);
        if (loaded.size > MAX_LOADED) loaded.delete(loaded.values().next().value as string);
        // It may have been loaded elsewhere, without getting in line
        const entry = waiting.get(url);
        waiting.delete(url);
        entry?.listeners.forEach(({ onStart }) => onStart());
    };

    const getServer = (url: string) => {
        const origin = /^\w+:\/\/[^/]+/.exec(url)?.[0] ?? '';
        const server = servers.get(origin) ?? { late: 0, loading: 0 };
        servers.set(origin, server);
        return server;
    };

    const start = (entry: Waiting) => {
        const { listeners, server, url } = entry;
        waiting.delete(url);
        loading.add(url);
        if (isOnScreen(entry)) urgent.add(url);
        server.loading++;
        let isLate = false;
        const patience = setTimeout(() => {
            isLate = true;
            server.late++;
            urgent.delete(url);
            update();
        }, PATIENCE_MS);
        load(url, (isLoaded) => {
            clearTimeout(patience);
            if (isLoaded) remember(url);
            if (isLate) server.late--;
            loading.delete(url);
            urgent.delete(url);
            server.loading--;
            update();
        });
        listeners.forEach(({ onStart }) => onStart());
    };

    const isScrolling = () => Date.now() - scrolledAt < SCROLL_END_MS;

    const hasRoom = ({ late, loading }: Server) => loading < LIMIT + (late ? 1 : 0);

    const isWanted = ({ listeners }: Waiting) => [...listeners].some(({ isActive }) => isActive());

    const isOnScreen = ({ listeners }: Waiting) =>
        [...listeners].some(({ isActive, isAhead }) => !isAhead && isActive());

    // Starts whatever may start now. Call it when pages have moved to the front or the back.
    const update = () => {
        clearTimeout(timer);
        timer = undefined;
        const now = Date.now();
        const isPassing = isScrolling();
        const scrollEnd = scrolledAt + SCROLL_END_MS;
        const queue = [...waiting.values()].filter(
            (entry) => hasRoom(entry.server) && isWanted(entry),
        );
        // In a scroll, the ones that came last stay on screen the longest
        if (isPassing) queue.reverse();
        const ahead = new Set(queue.filter((entry) => !isOnScreen(entry)));
        queue.sort((a, b) => Number(ahead.has(a)) - Number(ahead.has(b)));
        let wait = Infinity;
        for (const entry of queue) {
            if (!hasRoom(entry.server)) continue;
            const startsAt = ahead.has(entry) ? scrollEnd : entry.since + DWELL_MS;
            const left = isPassing ? startsAt - now : 0;
            if (left > 0) wait = Math.min(wait, left, scrollEnd - now);
            else start(entry);
        }
        if (wait < Infinity) timer = setTimeout(update, wait);
    };

    return {
        // Whether images are on their way or about to be, not counting the ones that take too long
        // or are only ahead of time
        isBusy: () =>
            urgent.size > 0 ||
            [...waiting.values()].some(
                (entry) =>
                    (hasRoom(entry.server) || entry.server.loading > entry.server.late) &&
                    isOnScreen(entry),
            ),
        isLoaded: (url: string) => loaded.has(url),
        isScrolling,
        onScroll: () => {
            scrolledAt = Date.now();
        },
        remember,
        // Puts an image in line. Returns a function that takes it out again. An image that has
        // started is loaded to its end, as the server would do so anyway.
        request: (url: string, listener: ImageListener) => {
            if (loading.has(url) || loaded.has(url)) {
                listener.onStart();
                return () => undefined;
            }
            const entry = waiting.get(url) ?? {
                listeners: new Set(),
                server: getServer(url),
                since: Date.now(),
                url,
            };
            waiting.set(url, entry);
            entry.listeners.add(listener);
            // Lets every cover that comes on screen in the same task get in line first
            timer ??= setTimeout(update, 0);
            return () => {
                entry.listeners.delete(listener);
                if (!entry.listeners.size && waiting.get(url) === entry) waiting.delete(url);
            };
        },
        update,
    };
}
