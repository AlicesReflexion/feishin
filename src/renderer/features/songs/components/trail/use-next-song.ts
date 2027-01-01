import { useCallback, useEffect, useState } from 'react';

import { prepareLetters } from '/@/renderer/features/shared/components/handwriting/pen';
import { Trail } from '/@/renderer/features/songs/store/trail.store';
import { subscribePlayerProgress } from '/@/renderer/store';

// How long before its end a song leads to the next one
const REVEAL_S = 30;

interface NextSongOptions {
    canMove: () => boolean;
    isLoaded: boolean;
    // None between favorites, or while the font is loading
    note?: string;
    trail: Trail;
}

// The next song shows up near the end of the current one, once the pen has written how they are
// related. If it starts before that, it is just there.
export const useNextSong = ({ canMove, isLoaded, note, trail }: NextSongOptions) => {
    const { at, reached, steps } = trail;
    const { duration } = steps[at].song;
    const next = at + 1 < steps.length ? steps[at + 1].id : undefined;
    const [told, setTold] = useState<{ id: string; isWriting: boolean }>();
    const isNew = at === reached && !!next;
    const isTold = isNew && told?.id === next;

    useEffect(() => {
        if (note) void prepareLetters(note);
    }, [note]);

    useEffect(() => {
        if (!isLoaded || !isNew || isTold || !next) return undefined;
        return subscribePlayerProgress(({ timestamp }) => {
            const seconds = duration / 1000;
            if (seconds - timestamp > Math.min(REVEAL_S, seconds / 2)) return;
            setTold({ id: next, isWriting: !!note && canMove() });
        });
    }, [canMove, duration, isNew, isLoaded, isTold, next, note]);

    const onWritten = useCallback(
        () => setTold((latest) => latest && { ...latest, isWriting: false }),
        [],
    );
    return {
        // The last one that the user can see, or that is being announced
        last: isTold ? at + 1 : reached,
        newStep: isTold && !told.isWriting ? next : undefined,
        onWritten,
        writing: isTold && told.isWriting ? next : undefined,
    };
};
