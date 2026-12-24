import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router';

import { useFullScreenPlayerStore } from '/@/renderer/store';

// Back closes the full screen player and leaves the page under it alone. A popstate can't be
// cancelled, so hide it from the router and step forward again.
//
// Must mount together with HashRouter, inside it: listeners on window run in the order they were
// added, whether they capture or not, and layout effects of children run before the router's own.
export const BackClosesFullscreen = () => {
    const location = useLocation();
    const indexRef = useRef(0);

    // The router keeps the index of each entry in its history state
    useLayoutEffect(() => {
        indexRef.current = window.history.state?.idx ?? 0;
    }, [location]);

    useLayoutEffect(() => {
        let isReturning = false;

        const handlePopState = (event: PopStateEvent) => {
            if (isReturning) {
                isReturning = false;
                event.stopImmediatePropagation();
                return;
            }

            const { actions, expanded } = useFullScreenPlayerStore.getState();
            const steps = indexRef.current - (event.state?.idx ?? indexRef.current);
            if (!expanded || steps <= 0) return;

            event.stopImmediatePropagation();
            isReturning = true;
            window.history.go(steps);
            actions.setStore({ expanded: false });
        };

        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, []);

    return null;
};
