import { LibraryParams } from '/@/renderer/api/subsonic/library/library-answers';

// What the user does, which the server has to know about

export interface ActionReply {
    id: string;
    message?: string;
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

export const isAction = (endpoint: string) => Object.hasOwn(ACTIONS, endpoint);

export const toActions = (endpoint: string, params: LibraryParams) => ACTIONS[endpoint](params);

// Sends them one after the other, as a star must not overtake the removal of the one before. They
// are kept until the server has them, even if that takes until the next start.
export class ActionQueue {
    actions: QueuedAction[] = [];
    private isSent = false;
    private retryTimer?: ReturnType<typeof setTimeout>;
    private send: ((action: QueuedAction) => void) | null = null;
    private startedAt: { item?: string; time: number } = { time: 0 };
    private readonly waiting = new Map<string, (isDone: boolean) => void>();

    constructor(private readonly write: (actions: QueuedAction[]) => void) {}

    // Whether the server takes them, or will once it is there again
    async add(actions: LibraryAction[]): Promise<boolean> {
        const queued = actions.map((action) => ({
            ...this.fromStart(action),
            id: crypto.randomUUID(),
        }));
        this.actions.push(...queued);
        this.write(this.actions);
        const results = queued.map(
            ({ id }) =>
                !this.send || new Promise<boolean>((resolve) => this.waiting.set(id, resolve)),
        );
        this.sendNext();
        return (await Promise.all(results)).every(Boolean);
    }

    connect(send: (action: QueuedAction) => void) {
        this.send = send;
        this.sendNext();
    }

    disconnect() {
        clearTimeout(this.retryTimer);
        this.send = null;
        this.isSent = false;
        for (const resolve of this.waiting.values()) resolve(true);
        this.waiting.clear();
    }

    settle({ id, retry, type }: ActionReply) {
        if (!this.isSent || this.actions[0]?.id !== id) return;
        if (retry) {
            this.retryTimer = setTimeout(() => {
                this.isSent = false;
                this.sendNext();
            }, RETRY_MS);
            return;
        }
        this.isSent = false;
        this.actions.shift();
        this.write(this.actions);
        this.waiting.get(id)?.(type === 'done');
        this.waiting.delete(id);
        this.sendNext();
    }

    // A play counts from the start of the song, but it is only one near its end
    private fromStart(action: LibraryAction): LibraryAction {
        const { startedAt } = this;
        if (action.type === 'nowPlaying') this.startedAt = action;
        if (action.type !== 'play') return action;
        this.startedAt = { time: 0 };
        return startedAt.item === action.item ? { ...action, time: startedAt.time } : action;
    }

    private sendNext() {
        if (!this.send || this.isSent || !this.actions.length) return;
        this.isSent = true;
        this.send(this.actions[0]);
    }
}
