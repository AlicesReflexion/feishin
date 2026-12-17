import {
    lstatSync,
    mkdirSync,
    readFileSync,
    realpathSync,
    renameSync,
    unlinkSync,
    writeFileSync,
} from 'node:fs';
import path from 'node:path';

export interface JsonStoreOptions {
    cwd: string;
    defaults?: Record<string, unknown>;
    logger?: StoreLogger;
}

type ChangeListener = (newValue: unknown, oldValue: unknown) => void;

type StoreLogger = {
    error: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
};

const cloneValue = <T>(value: T): T => {
    if (value === null || typeof value !== 'object') {
        return value;
    }
    return structuredClone(value);
};

const valuesEqual = (a: unknown, b: unknown): boolean => {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') {
        return false;
    }
    return JSON.stringify(a) === JSON.stringify(b);
};

const isTransientReadError = (code?: string): boolean =>
    code === 'EBUSY' || code === 'EPERM' || code === 'EACCES';

const RETRY_DELAYS_MS = [25, 50, 100];

const sleepSync = (ms: number): void => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

export class JsonStore {
    public readonly path: string;
    private data: Record<string, unknown>;
    private readonly defaults: Record<string, unknown>;
    private readonly listeners = new Map<string, Set<ChangeListener>>();
    private readonly logger: StoreLogger;
    private writesDisabled = false;

    constructor(options: JsonStoreOptions) {
        this.path = path.join(options.cwd, 'config.json');
        this.defaults = options.defaults ? cloneValue(options.defaults) : {};
        this.logger = options.logger ?? console;
        const fromDisk = this.readFromDisk();
        this.data = { ...cloneValue(this.defaults), ...fromDisk };
    }

    delete(key: string): void {
        if (!Object.prototype.hasOwnProperty.call(this.data, key)) return;
        const oldValue = this.data[key];
        delete this.data[key];
        this.writeToDisk();
        this.emitChange(key, this.defaults[key], oldValue);
    }

    get(key: string, defaultValue?: unknown): any {
        if (Object.prototype.hasOwnProperty.call(this.data, key) && this.data[key] !== undefined) {
            return cloneValue(this.data[key]);
        }
        if (
            Object.prototype.hasOwnProperty.call(this.defaults, key) &&
            this.defaults[key] !== undefined
        ) {
            return cloneValue(this.defaults[key]);
        }
        if (defaultValue !== undefined) {
            return cloneValue(defaultValue);
        }
        return undefined;
    }

    onDidChange(key: string, callback: ChangeListener): () => void {
        let set = this.listeners.get(key);
        if (!set) {
            set = new Set();
            this.listeners.set(key, set);
        }
        set.add(callback);
        return () => {
            set?.delete(callback);
        };
    }

    set(keyOrObject: Record<string, unknown> | string, value?: unknown): void {
        const entries: Array<[string, unknown]> =
            typeof keyOrObject === 'string' ? [[keyOrObject, value]] : Object.entries(keyOrObject);

        let dirty = false;
        const changed: Array<[string, unknown, unknown]> = [];

        for (const [key, nextRaw] of entries) {
            if (nextRaw === undefined) continue;
            const hasOwn = Object.prototype.hasOwnProperty.call(this.data, key);
            const prevValue = hasOwn ? this.data[key] : this.defaults[key];
            const nextValue = cloneValue(nextRaw);
            if (hasOwn && valuesEqual(this.data[key], nextValue)) {
                continue;
            }
            this.data[key] = nextValue;
            dirty = true;
            if (!valuesEqual(prevValue, nextValue)) {
                changed.push([key, nextValue, prevValue]);
            }
        }

        if (!dirty) return;

        this.writeToDisk();
        for (const [key, nextValue, prevValue] of changed) {
            this.emitChange(key, nextValue, prevValue);
        }
    }

    private backupCorruptFile(): void {
        const backupPath = `${this.path}.corrupt`;
        try {
            renameSync(this.path, backupPath);
            this.logger.warn(`Backed up corrupt settings file to ${backupPath}`);
        } catch (backupError) {
            this.writesDisabled = true;
            this.logger.error(
                'Failed to back up corrupt settings file; disabling settings writes to avoid data loss',
                backupError,
            );
        }
    }

    private emitChange(key: string, newValue: unknown, oldValue: unknown): void {
        const listeners = this.listeners.get(key);
        if (!listeners || listeners.size === 0) return;
        for (const listener of listeners) {
            listener(cloneValue(newValue), cloneValue(oldValue));
        }
    }

    private readFromDisk(): Record<string, unknown> {
        for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
            try {
                const raw = readFileSync(this.path, 'utf8').replace(/^\uFEFF/, '');
                const parsed: unknown = JSON.parse(raw);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    return parsed as Record<string, unknown>;
                }
                this.logger.warn('Settings file did not contain a JSON object');
                this.backupCorruptFile();
                return {};
            } catch (error) {
                const err = error as NodeJS.ErrnoException;
                if (err.code === 'ENOENT') {
                    return {};
                }
                if (error instanceof SyntaxError) {
                    this.logger.warn('Failed to parse settings file', error);
                    this.backupCorruptFile();
                    return {};
                }
                if (isTransientReadError(err.code) && attempt < RETRY_DELAYS_MS.length) {
                    sleepSync(RETRY_DELAYS_MS[attempt]);
                    continue;
                }
                // Preserve unreadable existing file rather than overwriting it with defaults.
                this.writesDisabled = true;
                this.logger.error(
                    'Failed to read settings file; disabling settings writes to avoid data loss',
                    error,
                );
                return {};
            }
        }
        return {};
    }

    private resolveWriteTarget(): string {
        try {
            if (lstatSync(this.path).isSymbolicLink()) {
                return realpathSync(this.path);
            }
        } catch {
            // File does not exist yet or cannot be stat'd; write to default path.
        }
        return this.path;
    }

    private writeToDisk(): void {
        if (this.writesDisabled) return;

        const targetPath = this.resolveWriteTarget();
        const targetDir = path.dirname(targetPath);
        const serialized = `${JSON.stringify(this.data, null, '\t')}\n`;
        const tmpPath = `${targetPath}.${process.pid}.tmp`;
        try {
            mkdirSync(targetDir, { recursive: true });
            writeFileSync(tmpPath, serialized, { encoding: 'utf8', flush: true });
            try {
                renameSync(tmpPath, targetPath);
            } catch {
                // Windows AV/indexers can briefly block atomic rename; fall back to direct write.
                writeFileSync(targetPath, serialized, { encoding: 'utf8', flush: true });
                try {
                    unlinkSync(tmpPath);
                } catch {
                    // Ignore temp cleanup failure
                }
            }
        } catch (error) {
            this.logger.error('Failed to persist settings file', error);
        }
    }
}
