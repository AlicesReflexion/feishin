import type { Location, NavigationType } from 'react-router';

export interface Page {
    id: number;
    idx: number;
    location: Location;
    navigationType: NavigationType;
}

export interface Stack {
    current: Page;
    // On screen until the fade is over, but not a page to go back to
    leaving?: Page;
    // Waits in the background, ready to be shown again
    previous?: Page;
    // The page on screen
    shown: number;
}

let nextId = 0;

export const createPage = (
    idx: number,
    location: Location,
    navigationType: NavigationType,
): Page => ({
    id: nextId++,
    idx,
    location,
    navigationType,
});

// `target` is a new page for where the navigation went, used unless there is one already
export function navigate(stack: Stack, target: Page): Stack {
    const { current, previous, shown } = stack;
    const { idx, location, navigationType } = target;
    // Filters, tabs and sorting replace the location of the page they are on
    if (
        navigationType === 'REPLACE' ||
        (location.key === current.location.key && location.pathname === current.location.pathname)
    ) {
        return { ...stack, current: { ...target, id: current.id } };
    }
    const kept = [previous, stack.leaving].find(
        (page) =>
            page?.idx === idx &&
            page.location.key === location.key &&
            page.location.pathname === location.pathname,
    );
    const next: Stack = {
        current: kept ?? target,
        previous: idx === current.idx + 1 ? current : undefined,
        shown: kept ? kept.id : shown,
    };
    const onScreen = [current, previous, stack.leaving].find((page) => page?.id === shown);
    if (onScreen !== next.current && onScreen !== next.previous) next.leaving = onScreen;
    return next;
}
