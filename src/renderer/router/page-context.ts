import { createContext } from 'react';

interface PageContextValue {
    // Position in the browser history
    idx?: number;
    // Whether the page is the one in front. Something to ask when an event comes in, not state:
    // moving a page to the back must not render it again.
    isActive: () => boolean;
}

export const PageContext = createContext<PageContextValue>({ isActive: () => true });
