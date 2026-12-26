import { useCallback, useState } from 'react';

// `initial` is the answer until the browser reports one, which takes at least a frame
export function useInViewport<T extends HTMLElement = HTMLElement>(initial = false) {
    const [inViewport, setInViewport] = useState(initial);
    const ref = useCallback((node: null | T) => {
        if (!node) return undefined;
        const observer = new IntersectionObserver(
            (entries) => setInViewport(entries[entries.length - 1].isIntersecting),
            // Within its page, so that nothing changes while the page itself moves
            { root: node.closest('[data-page]') },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, []);
    return { inViewport, ref };
}
