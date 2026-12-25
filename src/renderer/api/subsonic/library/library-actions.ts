import { nanoid } from 'nanoid';

import { LibraryParams } from '/@/renderer/api/subsonic/library/library-answers';

// What the user does, which the server has to know about

export interface ActionReply {
    id: string;
    retry?: boolean;
    type: 'done' | 'failed';
}
export type LibraryAction = { item: string } & (
    | { rating: number; type: 'rate' }
    | { time: number; type: 'nowPlaying' | 'play' | 'star' }
    | { type: 'unstar' }
);

export type QueuedAction = LibraryAction & { id: string };

const RETRY_MS = 5000;

// The later one of a kind counts
const KINDS: Partial<Record<LibraryAction['type'], string>> = {
    rate: 'rating',
    star: 'star',
    unstar: 'star',
};

const ACTIONS: Record<string, (params: LibraryParams) => LibraryAction[]> = {
    scrobble: ({ id = [], submission, time }) =>
        id.map((item, i) => ({
            item,
            time: Number(time?.[i] ?? Date.now()),
            type: submission?.[0] === 'false' ? 'nowPlaying' : 'play',
        })),
    setRating: ({ id = [], rating }) =>
        id.map((item) => ({ item, rating: Number(rating?.[0] ?? 0), type: 'rate' })),
    star: (params) => getItems(params).map((item) => ({ item, time: Date.now(), type: 'star' })),
    unstar: (params) => getItems(params).map((item) => ({ item, type: 'unstar' })),
};

const getItems = ({ albumId = [], artistId = [], id = [] }: LibraryParams) => [
    ...id,
    ...albumId,
    ...artistId,
];

// What it changes about a song
export const toSongFields = (action: LibraryAction) => {
    if (action.type === 'star') return { starred: new Date(action.time).toISOString() };
    if (action.type === 'unstar') return { starred: undefined };
    if (action.type === 'rate') return { userRating: action.rating || undefined };
    return {};
};

export const isAction = (endpoint: string) => Object.hasOwn(ACTIONS, endpoint);

export const toActions = (endpoint: string, params: LibraryParams) => ACTIONS[endpoint](params);

// Sends them one after the other, as a star must not overtake the removal of the one before. They
// are kept until the server has them, even if that takes until the next start.
export class ActionQueue {
    actions: QueuedAction[] = [];
    get isConnected() {
        return this.send !== null;
    }
    private hasWaited = false;
    private retryTimer?: ReturnType<typeof setTimeout>;
    private send: ((action: QueuedAction) => void) | null = null;
    // The one the server has yet to answer
    private sentId: null | string = null;

    private startedAt: { item?: string; time: number } = { time: 0 };

    constructor(
        private readonly write: (actions: QueuedAction[]) => void,
        // The server has all of them now, after some had to wait
        private readonly onCaughtUp: () => void,
    ) {}

    add(actions: LibraryAction[]) {
        this.actions.push(...actions.map((action) => ({ ...action, id: nanoid() })));
        this.write(this.actions);
        this.sendNext();
    }

    connect(send: (action: QueuedAction) => void) {
        this.send = send;
        this.hasWaited = this.actions.length > 0;
        this.sendNext();
    }

    disconnect() {
        clearTimeout(this.retryTimer);
        this.send = null;
        this.sentId = null;
    }

    // The newer ones go another way, and what they replace must not arrive after them.
    drop(newer: LibraryAction[]) {
        const isReplaced = ({ item, type }: LibraryAction) =>
            KINDS[type] !== undefined &&
            newer.some((action) => action.item === item && KINDS[action.type] === KINDS[type]);
        if (!this.actions.some(isReplaced)) return;
        this.actions = this.actions.filter((action) => !isReplaced(action));
        this.write(this.actions);
    }

    // A play counts from the start of the song, but it is only one near its end
    fromStart(action: LibraryAction): LibraryAction {
        const { startedAt } = this;
        if (action.type === 'nowPlaying') this.startedAt = action;
        if (action.type !== 'play') return action;
        this.startedAt = { time: 0 };
        return startedAt.item === action.item ? { ...action, time: startedAt.time } : action;
    }

    // Returns whether there were others
    keep(isValid: (item: string) => boolean): boolean {
        if (this.actions.every(({ item }) => isValid(item))) return false;
        this.actions = this.actions.filter(({ item }) => isValid(item));
        this.write(this.actions);
        return true;
    }

    // It only fails for good if the item is gone, and then the star is gone with it
    settle({ id, retry }: ActionReply) {
        if (this.sentId !== id) return;
        if (retry) {
            this.hasWaited = true;
            this.retryTimer = setTimeout(() => {
                this.sentId = null;
                this.sendNext();
            }, RETRY_MS);
            return;
        }
        this.sentId = null;
        this.actions = this.actions.filter((action) => action.id !== id);
        this.write(this.actions);
        if (this.hasWaited && !this.actions.length) {
            this.hasWaited = false;
            this.onCaughtUp();
        }
        this.sendNext();
    }

    private sendNext() {
        if (!this.send || this.sentId || !this.actions.length) return;
        this.sentId = this.actions[0].id;
        this.send(this.actions[0]);
    }
}
