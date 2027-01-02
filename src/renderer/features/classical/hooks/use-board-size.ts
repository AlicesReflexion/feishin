import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

// Without what moves or scales the page
const getSize = (node: HTMLElement) => {
    if (!node.clientWidth) return { height: 0, width: 0 };
    const { height, width } = getComputedStyle(node);
    return { height: parseFloat(height), width: parseFloat(width) };
};

// How large the page and the rooms in it are, before anything is painted. There is less for the rooms if
// the page `isLarge`, as there is more above them then.
export const useBoardSize = (isLarge: (width: number, height: number) => boolean) => {
    const board = useRef<HTMLDivElement>(null);
    const rooms = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ boardHeight: 0, height: 0, width: 0 });
    const hasKeys = isLarge(size.width, size.boardHeight);
    const measure = () => {
        const boardHeight = getSize(board.current!).height;
        const { height, width } = getSize(rooms.current!);
        setSize((last) =>
            last.boardHeight === boardHeight && last.height === height && last.width === width
                ? last
                : { boardHeight, height, width },
        );
    };
    useLayoutEffect(measure, [hasKeys]);
    useLayoutEffect(() => {
        // In the same frame
        const observer = new ResizeObserver(() => flushSync(measure));
        observer.observe(board.current!);
        observer.observe(rooms.current!);
        return () => observer.disconnect();
    }, []);
    return { board, hasKeys, height: size.height, rooms, width: size.width };
};
