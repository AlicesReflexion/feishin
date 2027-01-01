import clsx from 'clsx';
import { ReactNode, useEffect, useRef, useState } from 'react';

import styles from './written-text.module.css';

import { Handwriting } from '/@/renderer/features/shared/components/handwriting/handwriting';
import {
    measureNote,
    NoteLayout,
} from '/@/renderer/features/shared/components/handwriting/note-layout';
import {
    loadPenFont,
    prepareLetters,
} from '/@/renderer/features/shared/components/handwriting/pen';
import { isFlying } from '/@/renderer/features/shared/cover-flight/cover-flight';

// Until the page stands still
const PAUSE_MS = 150;
// A longer text is written faster, so that it doesn't take longer than this many letters
const MAX_LETTERS = 45;

// Pages are also built ahead or kept in the background, see page-stack.tsx
const whenShown = (element: Element) =>
    new Promise<void>((resolve) => {
        const page = element.closest('[data-page]');
        if (!page || page.hasAttribute('data-shown')) return resolve();
        const watching = new MutationObserver(() => {
            watching.disconnect();
            resolve();
        });
        watching.observe(page, { attributeFilter: ['data-shown'] });
    });

interface WrittenTextProps {
    children: ReactNode;
    className?: string;
}

// Handwriting that is written once it is on screen, letter by letter. The text itself is there all along
// but hidden, so that it takes its space and its links work.
export const WrittenText = ({ children, className }: WrittenTextProps) => {
    const ref = useRef<HTMLParagraphElement>(null);
    const [note, setNote] = useState<NoteLayout>();
    const [isWritten, setIsWritten] = useState(
        () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );

    useEffect(() => {
        const element = ref.current;
        if (isWritten || !element) return undefined;
        let isOver = false;
        let width: number | undefined;
        // The letters have another place then
        const resizing = new ResizeObserver(() => {
            if (element.offsetWidth !== width) setIsWritten(true);
        });
        const write = async () => {
            do {
                await whenShown(element);
                await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
            } while (isFlying());
            await loadPenFont();
            await prepareLetters(element.textContent);
            if (isOver) return;
            const measured = measureNote(element);
            width = measured.width;
            resizing.observe(element);
            // None if it has no size anymore
            if (measured.letters.length) setNote(measured);
            else setIsWritten(true);
        };
        write().catch(() => setIsWritten(true));
        return () => {
            isOver = true;
            resizing.disconnect();
        };
    }, [isWritten]);

    return (
        <p
            className={clsx(styles.text, className)}
            data-writing={!isWritten || undefined}
            ref={ref}
        >
            <span>{children}</span>
            {note && !isWritten && (
                <Handwriting
                    className={styles.pen}
                    isWriting
                    note={note}
                    onWritten={() => setIsWritten(true)}
                    speed={Math.max(1, note.letters.length / MAX_LETTERS)}
                />
            )}
        </p>
    );
};
