import { createContext, useContext } from 'react';

interface PageContextValue {
    // False while the page waits behind the one on screen
    active: boolean;
    // Position in the browser history
    idx?: number;
}

export const PageContext = createContext<PageContextValue>({ active: true });

export const usePageActive = () => useContext(PageContext).active;
