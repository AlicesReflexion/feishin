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

export function navigate(
    stack: Stack,
    idx: number,
    location: Location,
    navigationType: NavigationType,
): Stack {
    const { current, previous, shown } = stack;
    // Filters, tabs and sorting replace the location of the page they are on
    if (
        navigationType === 'REPLACE' ||
        (location.key === current.location.key && location.pathname === current.location.pathname)
    ) {
        return { ...stack, current: { ...current, idx, location, navigationType } };
    }
    const kept = [previous, stack.leaving].find(
        (page) => page?.idx === idx && page.location.key === location.key,
    );
    const next: Stack = kept
        ? { current: kept, shown: kept.id }
        : {
              current: createPage(idx, location, navigationType),
              previous: idx === current.idx + 1 ? current : undefined,
              shown,
          };
    const onScreen = [current, previous, stack.leaving].find((page) => page?.id === shown);
    if (onScreen !== next.current && onScreen !== next.previous) next.leaving = onScreen;
    return next;
}
