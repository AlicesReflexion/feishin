declare module 'castv2-client' {
    import { EventEmitter } from 'events';

    type Callback<T = unknown> = (err: Error | null, result: T) => void;

    export interface CastMediaStatus {
        currentItemId?: number;
        currentTime?: number;
        idleReason?: 'CANCELLED' | 'ERROR' | 'FINISHED' | 'INTERRUPTED';
        items?: { itemId: number; media?: { contentId: string } }[];
        media?: { contentId: string; duration?: number };
        mediaSessionId: number;
        playerState: 'BUFFERING' | 'IDLE' | 'PAUSED' | 'PLAYING';
    }

    export interface CastSession {
        appId: string;
        sessionId: string;
    }

    export interface CastVolume {
        level?: number;
        muted?: boolean;
    }

    export class Client extends EventEmitter {
        client: { socket: null | { localAddress?: string } };
        close(): void;
        connect(options: { host: string; port?: number }, callback: () => void): void;
        getSessions(callback: Callback<CastSession[]>): void;
        getVolume(callback: Callback<CastVolume>): void;
        join<T>(session: CastSession, app: new (...args: any[]) => T, callback: Callback<T>): void;
        launch<T>(app: new (...args: any[]) => T, callback: Callback<T>): void;
        setVolume(volume: CastVolume, callback: Callback<CastVolume>): void;
        stop(app: DefaultMediaReceiver, callback: Callback): void;
    }

    export class DefaultMediaReceiver extends EventEmitter {
        static APP_ID: string;
        media: { currentSession: CastMediaStatus | null };
        getStatus(callback: Callback<CastMediaStatus | null>): void;
        load(
            media: object,
            options: { autoplay?: boolean; currentTime?: number },
            callback: Callback<CastMediaStatus>,
        ): void;
        pause(callback: Callback<CastMediaStatus>): void;
        play(callback: Callback<CastMediaStatus>): void;
        queueInsert(items: object[], options: object, callback: Callback<CastMediaStatus>): void;
        queueRemove(itemIds: number[], options: object, callback: Callback<CastMediaStatus>): void;
        seek(currentTime: number, callback: Callback<CastMediaStatus>): void;
        stop(callback: Callback<CastMediaStatus>): void;
    }
}
