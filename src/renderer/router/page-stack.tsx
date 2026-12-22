import {
    memo,
    startTransition,
    Suspense,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    type Location,
    UNSAFE_LocationContext as LocationContext,
    NavigationType,
    UNSAFE_RouteContext as RouteContext,
    useLocation,
    useNavigationType,
} from 'react-router';

import styles from './page-stack.module.css';

import { updateCovers } from '/@/renderer/components/item-image/cover-playback';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useIsMobile } from '/@/renderer/hooks/use-is-mobile';
import { ContentRoutes } from '/@/renderer/router/content-routes';
import { PageContext } from '/@/renderer/router/page-context';
import { createPage, navigate, type Page, type Stack } from '/@/renderer/router/page-stack-state';
import { Spinner } from '/@/shared/components/spinner/spinner';

// The transition in page-stack.module.css
const FADE_MS = 200;
// How long the old page stays up for a new one that has nothing to show yet
const REVEAL_MS = 250;

const historyIndex = (): number => window.history.state?.idx ?? 0;

// Where each step of the history led, to rebuild the page before the current one
const visited = new Map<number, Location>();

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
    const [seen, setSeen] = useState(location);
    if (seen !== location) {
        setSeen(location);
        setStack(navigate(stack, historyIndex(), location, navigationType));
    }

    const { current, leaving, previous, shown } = stack;
    const isShown = shown === current.id;

    useLayoutEffect(() => {
        visited.set(current.idx, current.location);
    }, [current]);

    useLayoutEffect(updateCovers, [current.id]);

    useEffect(() => {
        if (isShown) return undefined;
        const timer = window.setTimeout(() => setStack(show(current.id)), REVEAL_MS);
        return () => window.clearTimeout(timer);
    }, [current.id, isShown]);

    useEffect(() => {
        if (!isShown || !leaving) return undefined;
        const timer = window.setTimeout(
            () => setStack((latest) => ({ ...latest, leaving: undefined })),
            FADE_MS + 50,
        );
        return () => window.clearTimeout(timer);
    }, [isShown, leaving]);

    const target = current.idx - 1;
    const needsPrevious = isShown && !leaving && !previous && visited.has(target);
    useEffect(() => {
        if (!needsPrevious) return undefined;
        const request = window.requestIdleCallback(() => {
            const page = createPage(target, visited.get(target)!, NavigationType.Pop);
            startTransition(() =>
                setStack((latest) =>
                    latest.current.id === current.id && !latest.previous
                        ? { ...latest, previous: page }
                        : latest,
                ),
            );
        });
        return () => window.cancelIdleCallback(request);
    }, [current.id, needsPrevious, target]);

    // In the order they were created, because React would restart what plays in a page it moves
    const pages = [previous, leaving, current]
        .filter((page) => page !== undefined)
        .sort((a, b) => a.id - b.id);

    return (
        <div className={styles.stack}>
            {pages.map((page) => (
                <PageView
                    active={page === current}
                    key={page.id}
                    onReady={setStack}
                    page={page}
                    shown={page.id === shown}
                />
            ))}
        </div>
    );
}

const show = (id: number) => (stack: Stack) =>
    stack.current.id === id && stack.shown !== id ? { ...stack, shown: id } : stack;

interface PageViewProps {
    active: boolean;
    onReady: (update: (stack: Stack) => Stack) => void;
    page: Page;
    shown: boolean;
}

// The page renders inside its own router context. With the one from outside, every page would
// follow the current location and render again on each navigation.
const ROOT_ROUTE = { isDataRoute: false, matches: [], outlet: null };

const PageView = memo(({ active, onReady, page, shown }: PageViewProps) => {
    const { id, idx, location, navigationType } = page;
    const router = useMemo(() => ({ location, navigationType }), [location, navigationType]);
    const context = useMemo(() => ({ active, idx }), [active, idx]);

    // Whatever keyboard focus was on when the page left
    const focused = useRef<HTMLElement | undefined>(undefined);
    useLayoutEffect(() => {
        const holder = document.activeElement;
        if (active && (!holder || holder === document.body || holder.closest('[inert]'))) {
            focused.current?.focus({ preventScroll: true });
        }
    }, [active]);

    return (
        <div
            className={styles.page}
            data-shown={shown || undefined}
            inert={!active}
            onFocus={({ target }) => {
                focused.current = target.matches(':focus-visible') ? target : undefined;
            }}
        >
            <PageContext.Provider value={context}>
                <LocationContext.Provider value={router}>
                    <RouteContext.Provider value={ROOT_ROUTE}>
                        <PageErrorBoundary>
                            <Suspense fallback={<Spinner container />}>
                                <ContentRoutes />
                                <Ready id={id} onReady={onReady} />
                            </Suspense>
                        </PageErrorBoundary>
                    </RouteContext.Provider>
                </LocationContext.Provider>
            </PageContext.Provider>
        </div>
    );
});

PageView.displayName = 'PageView';

// Reports the first time the page has something to show
function Ready({ id, onReady }: Pick<PageViewProps, 'onReady'> & { id: number }) {
    useLayoutEffect(() => onReady(show(id)), [id, onReady]);
    return null;
}
