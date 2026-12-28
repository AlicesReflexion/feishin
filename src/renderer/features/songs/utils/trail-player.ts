import minBy from 'lodash/minBy';
import shuffle from 'lodash/shuffle';

import {
    addStep,
    findStep,
    removeStep,
    Trail,
    TrailStep,
    visitStep,
} from '/@/renderer/features/songs/store/trail.store';
import { RelatedSongResponse, Song } from '/@/shared/types/domain-types';

const RETRY_MS = 10_000;

export interface TrailHost {
    // To the end of the queue
    append: (step: TrailStep) => void;
    fetchNext: (trail: Trail) => Promise<null | RelatedSongResponse>;
    isPlayable: (song: Song) => boolean;
    look: () => TrailQueue;
    onError: (error: unknown) => void;
}

export interface TrailQueue {
    // The current song, as the queue knows it
    current?: string;
    currentStep?: string;
    // How many songs follow the current one
    remaining: number;
    // Those of all songs in the queue, in their order
    steps: string[];
}

// One of those that played the fewest times, so all of them do before one comes again
export const pickFavorite = (favorites: Song[], past: string[], skipped: string[]) => {
    const counts = new Map<string, number>();
    for (const id of past) counts.set(id, (counts.get(id) ?? 0) + 1);
    const wanted = favorites.filter(({ id }) => !skipped.includes(id));
    const others = wanted.filter(({ id }) => id !== past.at(-1));
    return minBy(shuffle(others.length ? others : wanted), ({ id }) => counts.get(id) ?? 0);
};

// Keeps the queue one song ahead of a trail. What the user adds to the queue plays before the trail
// goes on, and once they play something else instead, it ends.
export class TrailPlayer {
    private before?: TrailQueue;
    private host: TrailHost;
    private isBusy = false;
    private isStopped = false;
    private retry?: ReturnType<typeof setTimeout>;

    constructor(host: TrailHost) {
        this.host = host;
    }

    stop() {
        this.isStopped = true;
        clearTimeout(this.retry);
    }

    // After every change of the queue
    update() {
        if (this.isStopped) return;
        const { before } = this;
        const queue = this.host.look();
        this.before = queue;

        const current = findStep(queue.currentStep);
        if (current) visitStep(current.trail, current.index);
        if (queue.remaining > 0) return;

        const last = findStep(queue.steps.at(-1));
        if (!last) return;
        const next = last.trail.steps[last.index + 1];
        if (!next) {
            void this.extend(last.trail);
            return;
        }
        // The user doesn't want to hear it
        const isRemoved =
            before?.current === queue.current &&
            before?.steps.includes(next.id) &&
            !queue.steps.includes(next.id);
        if (!isRemoved && this.host.isPlayable(next.song)) {
            this.host.append(next);
            return;
        }
        removeStep(last.trail, last.index + 1);
        this.update();
    }

    private async extend(trail: Trail) {
        if (this.isBusy) return;
        this.isBusy = true;
        clearTimeout(this.retry);
        let next: null | RelatedSongResponse = null;
        let hasFailed = false;
        try {
            next = await this.host.fetchNext(trail);
        } catch (error) {
            hasFailed = true;
            this.host.onError(error);
        }
        this.isBusy = false;
        if (this.isStopped) return;

        // It can be another trail by now, or have changed
        const end = trail.steps.at(-1)!;
        const now = findStep(end.id);
        const isSame = now?.trail.steps.at(-1) === end;
        if (hasFailed) this.retry = setTimeout(() => this.update(), RETRY_MS);
        else if (next && isSame) addStep(now!.trail, next);
        // There is nothing that could follow
        if (!hasFailed && (next || !isSame)) this.update();
    }
}
