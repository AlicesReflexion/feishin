import clsx from 'clsx';
import { ReactNode, useEffect, useRef, useState } from 'react';

import styles from './written-text.module.css';

import { Handwriting } from '/@/renderer/features/shared/components/handwriting/handwriting';
import {
    measureNote,
    NoteLayout,
} from '/@/renderer/features/shared/components/handwriting/note-layout';
import {
    findNewLetter,
    getStrokes,
    loadPenFont,
} from '/@/renderer/features/shared/components/handwriting/pen';
import { isFlying } from '/@/renderer/features/shared/cover-flight/cover-flight';
import { imageQueue } from '/@/shared/components/image/image-queue';

// Until the page stands still
const PAUSE_MS = 150;
// A longer text is written faster, so that it doesn't take longer than this many letters
const MAX_LETTERS = 45;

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
        // Pages are also built ahead or kept in the background, see page-stack.tsx
        const page = element.closest('[data-page]');
        const isShown = () => !page || page.hasAttribute('data-shown');
        const isMoving = () =>
            isFlying() || imageQueue.isScrolling() || !!page?.hasAttribute('data-moving');
        let idle = 0;
        let timer = 0;
        let width: number | undefined;

        // One step at a time, whenever nothing is moving
        const prepare = () => {
            if (!isShown()) return;
            if (isMoving()) {
                wait();
                return;
            }
            const letter = findNewLetter(element.textContent);
            if (letter) {
                idle = window.requestIdleCallback(() => {
                    if (!isMoving()) getStrokes(letter);
                    prepare();
                });
                return;
            }
            const measured = measureNote(element);
            width = measured.width;
            resizing.observe(element);
            setNote(measured);
        };
        const wait = () => {
            timer = window.setTimeout(prepare, PAUSE_MS);
        };
        const stop = () => {
            window.clearTimeout(timer);
            window.cancelIdleCallback(idle);
        };

        // The letters have another place then
        const resizing = new ResizeObserver(() => {
            if (element.offsetWidth !== width) setIsWritten(true);
        });
        const watching = new MutationObserver(() => {
            stop();
            if (width !== undefined) setIsWritten(true);
            else if (isShown()) wait();
        });
        let isOver = false;
        void loadPenFont().then(() => {
            if (isOver) return;
            if (page) watching.observe(page, { attributeFilter: ['data-shown'] });
            wait();
        });
        return () => {
            isOver = true;
            stop();
            resizing.disconnect();
            watching.disconnect();
        };
    }, [isWritten]);

    return (
        <p
            className={clsx(styles.text, className)}
            data-writing={!isWritten || undefined}
            // The outline of a link would be hidden along with the text
            onFocus={({ target }) => {
                if (target.matches(':focus-visible')) setIsWritten(true);
            }}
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
