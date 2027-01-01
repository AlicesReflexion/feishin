import { RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

const offsets = new Map<string, number>();

// Brings a whole page back to where it was, by the ref of its NativeScrollArea
export function useSavedPageScroll(scrollRef: RefObject<HTMLElement | null>) {
    const attach = useSavedScroll('page');
    const save = useRef<() => void>(undefined);
    useEffect(() => {
        // Made in an effect of NativeScrollArea
        const viewport = scrollRef.current?.querySelector<HTMLElement>(
            '[data-overlayscrollbars-viewport]',
        );
        save.current = attach(viewport ?? null);
    }, [attach, scrollRef]);
    // While it is still in the document
    useLayoutEffect(() => () => save.current?.(), [attach]);
}

// Ref for a scroll container that should come back to where it was when its page is rebuilt
export function useSavedScroll(name: string) {
    const id = `${useLocation().key}:${name}`;
    const isReturn = useNavigationType() === 'POP';
    return useCallback(
        (node: HTMLElement | null) => {
            if (!node) return undefined;
            if (isReturn) node.scrollTop = offsets.get(id) ?? 0;
            return () => {
                offsets.delete(id);
                offsets.set(id, node.scrollTop);
                if (offsets.size > 100) offsets.delete(offsets.keys().next().value!);
            };
        },
        [id, isReturn],
    );
}
