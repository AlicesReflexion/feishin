import sample from 'lodash/sample';
import sortBy from 'lodash/sortBy';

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
    currentStep?: string;
    // Of all songs in the queue
    ids: string[];
    // How many songs follow the current one
    remaining: number;
    // Of the songs that have one, in their order
    steps: string[];
}

// One that hasn't played yet. After that, one of the half that played the longest time ago.
export const pickFavorite = (favorites: Song[], past: string[], skipped: string[]) => {
    const last = new Map(past.map((id, index) => [id, index]));
    const wanted = favorites.filter(({ id }) => !skipped.includes(id));
    const unheard = wanted.filter(({ id }) => !last.has(id));
    if (unheard.length) return sample(unheard);
    const oldest = sortBy(wanted, ({ id }) => last.get(id));
    return sample(oldest.slice(0, Math.ceil(oldest.length / 2)));
};

// Keeps the queue one song ahead of a trail. What the user adds to the queue plays before the trail
// goes on, and once they play something else instead, it ends.
export class TrailPlayer {
    private before?: TrailQueue;
    private host: TrailHost;
    private isStopped = false;
    private retry?: ReturnType<typeof setTimeout>;
    // The step whose next song is being looked for
    private searchedFor?: string;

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
        // The user doesn't want to hear what they take out of the queue. If it has other songs or none,
        // something else plays instead.
        const known = new Set(before?.steps.length ? before.ids : []);
        if (before && queue.ids.length && queue.ids.every((id) => known.has(id))) {
            const queued = new Set(queue.steps);
            for (const id of before.steps) {
                const removed = queued.has(id) ? undefined : findStep(id);
                if (removed && removed.index > removed.trail.at) {
                    removeStep(removed.trail, removed.index);
                }
            }
        }
        if (queue.remaining > 0) return;

        const last = findStep(queue.steps.at(-1));
        if (!last) return;
        const next = last.trail.steps[last.index + 1];
        if (!next) {
            void this.extend(last.trail);
            return;
        }
        if (this.host.isPlayable(next.song)) {
            this.host.append(next);
            return;
        }
        removeStep(last.trail, last.index + 1);
        this.update();
    }

    private async extend(trail: Trail) {
        const end = trail.steps.at(-1)!;
        if (this.searchedFor === end.id) return;
        this.searchedFor = end.id;
        clearTimeout(this.retry);
        let next: null | RelatedSongResponse = null;
        let hasFailed = false;
        try {
            next = await this.host.fetchNext(trail);
        } catch (error) {
            hasFailed = true;
            this.host.onError(error);
        }
        // The queue goes on with something else by now
        if (this.isStopped || this.searchedFor !== end.id) return;
        this.searchedFor = undefined;

        if (hasFailed) {
            this.retry = setTimeout(() => this.update(), RETRY_MS);
            return;
        }
        // The trail can have changed, or be gone
        const now = findStep(end.id);
        if (!next || now?.trail.steps.at(-1)?.id !== end.id) return;
        addStep(now.trail, next);
        this.update();
    }
}
