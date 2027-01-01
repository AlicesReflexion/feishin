import {
    memo,
    startTransition,
    Suspense,
    useCallback,
    useContext,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    type Location,
    UNSAFE_LocationContext as LocationContext,
    UNSAFE_NavigationContext as NavigationContext,
    NavigationType,
    UNSAFE_RouteContext as RouteContext,
    useLocation,
    useNavigationType,
} from 'react-router';

import styles from './page-stack.module.css';

import { updateCovers } from '/@/renderer/components/item-image/cover-playback';
import { prefetchArtist } from '/@/renderer/features/artists/api/prefetch-artist';
import { flyBetweenGenres } from '/@/renderer/features/genres/utils/genre-flight';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import {
    beforeArtist,
    expectNothing,
    expectPage,
    findArtist,
    flyThroughHistory,
    isArtistPage,
    isFlying,
    onPageChange,
    onPageShown,
    onStackUnmount,
    prepareFlight,
    revealDelay,
    startFlight,
} from '/@/renderer/features/shared/cover-flight/cover-flight';
import { useIsMobile } from '/@/renderer/hooks/use-is-mobile';
import { ContentRoutes, loadRoutes } from '/@/renderer/router/content-routes';
import { PageContext } from '/@/renderer/router/page-context';
import {
    canMovePages,
    liftPage,
    MOVE_MS,
    movePages,
    putDownPage,
    stopMoves,
    whenStarted,
} from '/@/renderer/router/page-pane';
import { createPage, navigate, type Page, type Stack } from '/@/renderer/router/page-stack-state';
import { getDirection } from '/@/renderer/router/sections';
import { imageQueue } from '/@/shared/components/image/image-queue';
import { Spinner } from '/@/shared/components/spinner/spinner';

// How long the old page stays up for a new one that has nothing to show yet
const REVEAL_MS = 250;
// The first frames of a flight are the ones that cost the most
const TAKEOFF_MS = 50;
// Between the steps to the rehearsal, and how long that takes to be drawn
const REHEARSAL_STEP_MS = 500;
const REHEARSAL_MS = 500;

function whenIdle(run: () => void) {
    if (typeof window.requestIdleCallback === 'function') {
        const id = window.requestIdleCallback(run);
        return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(run, 1000);
    return () => window.clearTimeout(timer);
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const historyIndex = (): number => window.history.state?.idx ?? 0;

// Where each step of the history led, to rebuild the page before the current one
const visited = new Map<number, Location>();
const MAX_VISITED = 50;
// The link keyboard focus was on, by the key of its page's location, for a page that is rebuilt
const focusedLinks = new Map<string, { href: string; occurrence: number }>();
// Kinds of pages that were drawn in advance, or have been shown
const rehearsed = new Set<'artist' | 'genre'>();
const KINDS = 2;

const hasPortrait = (stack: HTMLElement, page: string) =>
    !!stack.querySelector(`${page} [data-cover-of^="/library/album-artists/"]`);

// Of a tile that can be seen and has its covers, or nothing would fly
const findGenre = (stack: HTMLElement) => {
    const { bottom, top } = stack.getBoundingClientRect();
    const tile = [
        ...stack.querySelectorAll<HTMLElement>('[data-shown] [data-genre-tile]:has(img)'),
    ].find((tile) => {
        const box = tile.getBoundingClientRect();
        return box.top >= top && box.bottom <= bottom;
    });
    const pathname = tile?.getAttribute('href')?.replace(/^#/, '');
    return pathname ? { id: undefined, pathname } : undefined;
};

// Shows the current page and keeps the one before it mounted, so that going back is instant and
// the two can fade into each other
export const PageStack = () => {
    const isMobile = useIsMobile();
    return isMobile ? <ContentRoutes /> : <DesktopPages />;
};

function DesktopPages() {
    const location = useLocation();
    const navigationType = useNavigationType();
    const [stack, setStack] = useState<Stack>(() => {
        const current = createPage(historyIndex(), location, navigationType);
        return { current, shown: current.id };
    });
    // Not while rendering, where React loses the update if another one is waiting. The page is
    // created out here because the update itself can run more than once.
    const seen = useRef(location);
    const root = useRef<HTMLDivElement>(null);
    const onScreen = useRef<{ idx: number; pathname: string; view: HTMLElement }>(undefined);
    // Opens the page that waits for the one before it to be picked up
    const openWaiting = useRef<() => void>(undefined);
    useLayoutEffect(() => {
        if (seen.current === location) return;
        seen.current = location;
        openWaiting.current?.();
        const page = createPage(historyIndex(), location, navigationType);
        const open = () => {
            if (openWaiting.current === open) openWaiting.current = undefined;
            setStack((latest) => navigate(latest, page));
        };
        // Before the new page is rendered, which can take a while
        const openAfter = (start: Promise<unknown>) => {
            openWaiting.current = open;
            void start.then(() => {
                if (openWaiting.current === open) open();
            });
        };
        const from = onScreen.current;
        const isBack = !!from && page.idx < from.idx;
        const mayTakeOff =
            !!from &&
            navigationType === NavigationType.Pop &&
            (!isBack || isArtistPage(from.pathname));
        const takeoff = mayTakeOff && flyThroughHistory(root.current!, location.pathname, isBack);
        if (takeoff) {
            openAfter(whenStarted(takeoff));
            return;
        }
        const artist = from && page.idx > from.idx && beforeArtist(from.view, location.pathname);
        if (artist) {
            openAfter(Promise.race([artist, sleep(REVEAL_MS)]));
            return;
        }
        // Going back from an album or an artist, the cover may fly. That is only known once the page is open.
        const mayFlyBack =
            !!from && page.idx < from.idx && !!from.view.querySelector('[data-cover-of]');
        if (
            !from ||
            navigationType === NavigationType.Replace ||
            !getDirection(from.pathname, location.pathname) ||
            !canMovePages() ||
            isFlying() ||
            mayFlyBack
        ) {
            open();
            return;
        }
        openAfter(liftPage(from.view));
    }, [location, navigationType]);
    useEffect(
        () => () => {
            openWaiting.current = undefined;
            stopMoves();
        },
        [],
    );

    const { current, leaving, previous, shown } = stack;
    const isShown = shown === current.id;

    useLayoutEffect(() => {
        visited.delete(current.idx);
        visited.set(current.idx, current.location);
        if (visited.size > MAX_VISITED) visited.delete(visited.keys().next().value!);
    }, [current]);

    // If this fails, the route itself reports it
    useEffect(() => whenIdle(() => void loadRoutes().catch(() => undefined)), []);

    // The first page of an artist or a genre costs the graphics card about ten frames, for shaders that
    // nothing else needs. So one is drawn in advance where nobody sees it, once per session.
    const [rehearsal, setRehearsal] = useState<{ behind: number; page: Page }>();
    const isSettled = isShown && !leaving;
    useEffect(() => {
        if (rehearsed.size === KINDS || !isSettled) return undefined;
        let page: Page | undefined;
        let isLoaded = false;
        // One step at a time, whenever nothing is moving. The links may only come with the data.
        const timer = window.setInterval(() => {
            if (isFlying() || imageQueue.isScrolling() || imageQueue.isBusy()) return;
            // The real one has been drawn
            if (hasPortrait(root.current!, '[data-shown]')) rehearsed.add('artist');
            if (!page) {
                const artist = !rehearsed.has('artist') && findArtist(root.current!);
                const found =
                    artist ||
                    // Without motion, nothing would fly
                    (!rehearsed.has('genre') && canMovePages() && findGenre(root.current!));
                if (!found) return;
                const { id, pathname } = found;
                const location = { hash: '', key: 'rehearsal', pathname, search: '', state: null };
                page = createPage(current.idx + 1, location, NavigationType.Push);
                if (id) void prefetchArtist(id).then(() => (isLoaded = true));
                // Tiles only have covers with a copy of the library, which has the albums too
                else isLoaded = true;
            }
            if (!isLoaded) return;
            window.clearInterval(timer);
            const next = { behind: current.id, page };
            startTransition(() => setRehearsal(next));
        }, REHEARSAL_STEP_MS);
        return () => window.clearInterval(timer);
    }, [current, isSettled]);
    const endRehearsal = useCallback(() => {
        const view = root.current!.querySelector<HTMLElement>(`.${styles.rehearsal} > *`);
        // Without the portrait it was an error, or the way to the compilations. The next page tries again.
        if (hasPortrait(root.current!, `.${styles.rehearsal}`)) rehearsed.add('artist');
        void (async () => {
            const shownView = onScreen.current?.view;
            if (view?.querySelector('[data-genre-band]') && shownView) {
                for (const [from, to] of [
                    [shownView, view],
                    [view, shownView],
                ]) {
                    await sleep(REHEARSAL_MS / 3);
                    if (!view.isConnected || onScreen.current?.view !== shownView) break;
                    // Otherwise the tile has been scrolled away. The next page tries again.
                    if (flyBetweenGenres(root.current!, from, to, true)) rehearsed.add('genre');
                }
            }
            window.setTimeout(() => setRehearsal(undefined), REHEARSAL_MS);
        })();
    }, []);

    const lastIdx = useRef(current.idx);
    useLayoutEffect(() => {
        const isBack = current.idx < lastIdx.current;
        lastIdx.current = current.idx;
        // First, because no other cover may start while one is flying
        onPageChange(root.current!, current.location.pathname, isBack);
        updateCovers();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [current.id]);
    useEffect(() => {
        // Covers of the page in the back wait until it returns, and until a flight has taken off
        const timer = window.setTimeout(imageQueue.update, TAKEOFF_MS);
        return () => window.clearTimeout(timer);
    }, [current.id]);
    useLayoutEffect(onPageShown, [shown]);
    // After onPageChange, which decides whether a cover flies back
    useLayoutEffect(() => {
        if (!isShown) return;
        const { idx, location } = current;
        const { pathname } = location;
        const view = root.current!.querySelector<HTMLElement>(':scope > [data-shown]')!;
        const from = onScreen.current;
        onScreen.current = { idx, pathname, view };
        if (from?.view === view) {
            // Back again before the next page was opened
            if (!openWaiting.current) putDownPage(view);
            return;
        }
        const isMoving = !!from && canMovePages() && !isFlying();
        movePages(from?.view, view, isMoving ? getDirection(from.pathname, pathname) : 0);
        flyBetweenGenres(root.current!, from?.view, view);
        // The stack changes with every navigation, even one that ends where it started
    }, [current, isShown, stack]);
    useEffect(() => onStackUnmount, []);

    const reveal = useCallback((id: number) => {
        window.setTimeout(() => setStack(show(id)), revealDelay());
    }, []);

    useEffect(() => {
        if (isShown) return undefined;
        const timer = window.setTimeout(() => reveal(current.id), REVEAL_MS);
        return () => window.clearTimeout(timer);
    }, [current.id, isShown, reveal]);

    useEffect(() => {
        if (!isShown || !leaving) return undefined;
        const timer = window.setTimeout(
            () => setStack((latest) => ({ ...latest, leaving: undefined })),
            MOVE_MS + 50,
        );
        return () => window.clearTimeout(timer);
    }, [isShown, leaving]);

    const target = current.idx - 1;
    const needsPrevious = isShown && !leaving && !previous && visited.has(target);
    useEffect(() => {
        if (!needsPrevious) return undefined;
        return whenIdle(() => {
            const page = createPage(target, visited.get(target)!, NavigationType.Pop);
            startTransition(() =>
                setStack((latest) =>
                    latest.current.id === current.id && !latest.previous
                        ? { ...latest, previous: page }
                        : latest,
                ),
            );
        });
    }, [current.id, needsPrevious, target]);

    // In the order they were created, because React would restart what plays in a page it moves
    const pages = [previous, leaving, current]
        .filter((page) => page !== undefined)
        .sort((a, b) => a.id - b.id);

    return (
        <div
            className={styles.stack}
            onClickCapture={(event) => {
                const { altKey, button, ctrlKey, metaKey, shiftKey } = event;
                if (button || altKey || ctrlKey || metaKey || shiftKey) return;
                if (!startFlight(event.currentTarget, event.target)) return;
                event.preventDefault();
                event.stopPropagation();
            }}
            onFocusCapture={(event) => expectPage(event.currentTarget, event.target)}
            onPointerDownCapture={(event) => {
                if (event.button !== 0) return;
                expectPage(event.currentTarget, event.target, true);
                prepareFlight(event.currentTarget, event.target);
            }}
            onPointerLeave={expectNothing}
            onPointerOverCapture={(event) => expectPage(event.currentTarget, event.target)}
            ref={root}
        >
            {pages.map((page) => (
                <PageView
                    active={page === current}
                    key={page.id}
                    onReady={reveal}
                    page={page}
                    shown={page.id === shown}
                />
            ))}
            {rehearsal?.behind === current.id && (
                <div className={styles.rehearsal} key={rehearsal.page.id}>
                    <PageView
                        active={false}
                        onReady={endRehearsal}
                        page={rehearsal.page}
                        shown={false}
                    />
                </div>
            )}
        </div>
    );
}

const show = (id: number) => (stack: Stack) =>
    stack.current.id === id && stack.shown !== id ? { ...stack, shown: id } : stack;

interface PageViewProps {
    active: boolean;
    onReady: (id: number) => void;
    page: Page;
    shown: boolean;
}

// The page renders inside its own router context. With the one from outside, every page would
// follow the current location and render again on each navigation.
const ROOT_ROUTE = { isDataRoute: false, matches: [], outlet: null };

const PageView = memo(({ active, onReady, page, shown }: PageViewProps) => {
    const { id, idx, location, navigationType } = page;
    const router = useMemo(() => ({ location, navigationType }), [location, navigationType]);

    const navigation = useContext(NavigationContext);
    const { navigator } = navigation;
    const isActive = useRef(active);
    const context = useMemo(() => ({ idx, isActive: () => isActive.current }), [idx]);
    const deferred = useRef<Parameters<typeof navigator.replace>>(undefined);
    // A page in the background must not take the one in front somewhere else. Moves away from it
    // are dropped, and a change to its own address waits until it is back.
    const guarded = useMemo(
        () => ({
            ...navigation,
            navigator: {
                createHref: navigator.createHref,
                encodeLocation: navigator.encodeLocation,
                go: (...args: Parameters<typeof navigator.go>) => {
                    if (isActive.current) navigator.go(...args);
                },
                push: (...args: Parameters<typeof navigator.push>) => {
                    if (isActive.current) navigator.push(...args);
                },
                replace: (...args: Parameters<typeof navigator.replace>) => {
                    if (isActive.current) navigator.replace(...args);
                    else deferred.current = args;
                },
            },
        }),
        [navigation, navigator],
    );
    useLayoutEffect(() => {
        isActive.current = active;
        if (active && deferred.current) {
            navigator.replace(...deferred.current);
            deferred.current = undefined;
        }
        return () => {
            isActive.current = false;
        };
    }, [active, navigator]);

    // Moving the page to the front or the back renders nothing inside it
    const content = useMemo(
        () => (
            <PageErrorBoundary>
                <Suspense fallback={<Spinner container />}>
                    <ContentRoutes />
                    <Ready id={id} onReady={onReady} />
                </Suspense>
            </PageErrorBoundary>
        ),
        [id, onReady],
    );

    const root = useRef<HTMLDivElement>(null);
    // Whatever keyboard focus was on when the page left
    const focused = useRef<HTMLElement>(undefined);
    useLayoutEffect(() => {
        if (!active) return undefined;
        const linksTo = (href: string) =>
            [...(root.current?.querySelectorAll('a:not([tabindex="-1"])') ?? [])].filter(
                (link) => link.getAttribute('href') === href,
            ) as HTMLElement[];

        const holder = document.activeElement;
        if (!holder || holder === document.body || holder.closest('[inert]')) {
            const saved = focusedLinks.get(location.key);
            const target = focused.current?.isConnected
                ? focused.current
                : saved && linksTo(saved.href)[saved.occurrence];
            target?.focus({ preventScroll: true });
        }
        return () => {
            focusedLinks.delete(location.key);
            const href = focused.current?.getAttribute('href');
            if (!href) return;
            // A page can have several links to the same album
            const occurrence = linksTo(href).indexOf(focused.current!);
            focusedLinks.set(location.key, { href, occurrence });
            if (focusedLinks.size > MAX_VISITED) {
                focusedLinks.delete(focusedLinks.keys().next().value!);
            }
        };
    }, [active, location.key]);

    return (
        <div
            className={styles.page}
            data-page
            data-shown={shown || undefined}
            inert={!active}
            onFocus={({ target }) => {
                focused.current = target.matches(':focus-visible') ? target : undefined;
            }}
            ref={root}
        >
            <PageContext.Provider value={context}>
                <NavigationContext.Provider value={guarded}>
                    <LocationContext.Provider value={router}>
                        <RouteContext.Provider value={ROOT_ROUTE}>{content}</RouteContext.Provider>
                    </LocationContext.Provider>
                </NavigationContext.Provider>
            </PageContext.Provider>
        </div>
    );
});

PageView.displayName = 'PageView';

// Reports the first time the page has something to show
function Ready({ id, onReady }: Pick<PageViewProps, 'onReady'> & { id: number }) {
    useLayoutEffect(() => onReady(id), [id, onReady]);
    return null;
}
