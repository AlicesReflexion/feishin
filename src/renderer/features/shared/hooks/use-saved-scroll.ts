import { RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

const offsets = new Map<string, number>();

// The key of the visit whose positions a page takes up again: its own after going back to it, or the one
// that a link `resumes`
export function useReturnKey(): string | undefined {
    const { key, state } = useLocation();
    return useNavigationType() === 'POP' ? key : state?.resumes;
}

// Brings a whole page back to where it was, by the ref of its NativeScrollArea, or a list `inside` of it
export function useSavedPageScroll(
    scrollRef: RefObject<HTMLElement | null>,
    inside = '[data-overlayscrollbars-viewport]',
) {
    const attach = useSavedScroll(inside);
    const save = useRef<() => void>(undefined);
    useEffect(() => {
        // An effect of NativeScrollArea makes the viewport and moves everything into it, which scrolls a
        // list back to its top
        const node = scrollRef.current?.querySelector<HTMLElement>(inside);
        save.current = attach(node ?? null);
    }, [attach, inside, scrollRef]);
    // While it is still in the document
    useLayoutEffect(() => () => save.current?.(), [attach]);
}

// Ref for a scroll container that should come back to where it was when its page is rebuilt
export function useSavedScroll(name: string) {
    const id = `${useLocation().key}:${name}`;
    const returnKey = useReturnKey();
    return useCallback(
        (node: HTMLElement | null) => {
            if (!node) return undefined;
            if (returnKey) node.scrollTop = offsets.get(`${returnKey}:${name}`) ?? 0;
            return () => {
                offsets.delete(id);
                offsets.set(id, node.scrollTop);
                if (offsets.size > 100) offsets.delete(offsets.keys().next().value!);
            };
        },
        [id, name, returnKey],
    );
}
