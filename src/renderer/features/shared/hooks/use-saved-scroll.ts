import { useCallback } from 'react';
import { useLocation, useNavigationType } from 'react-router';

const offsets = new Map<string, number>();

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
