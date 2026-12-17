import { useEffect, useState } from 'react';

import { logger } from '/@/renderer/utils/logger';

export interface LazyLoader<T> {
    get: () => null | T;
    load: () => Promise<T>;
}

export function createLazyLoader<T>(importer: () => Promise<T>): LazyLoader<T> {
    let cached: null | T = null;
    let inflight: null | Promise<T> = null;

    return {
        get: () => cached,
        load: () => {
            if (cached !== null) return Promise.resolve(cached);
            inflight ??= importer()
                .then((value) => {
                    cached = value;
                    return value;
                })
                .catch((error) => {
                    inflight = null;
                    throw error;
                });
            return inflight;
        },
    };
}

export function useLazyValue<T>(
    loader: LazyLoader<T>,
    options: { enabled: boolean; idle?: boolean; label: string },
): null | T {
    const { enabled, idle = false, label } = options;
    const [value, setValue] = useState<null | T>(() => loader.get());

    useEffect(() => {
        if (value !== null) return undefined;
        if (!enabled && !idle) return undefined;

        let cancelled = false;
        const run = () => {
            loader
                .load()
                .then((loaded) => {
                    if (!cancelled) {
                        setValue(() => loaded);
                    }
                })
                .catch((error) => {
                    logger.error(`Failed to load ${label}`, { error: String(error) });
                });
        };

        if (enabled) {
            run();
            return () => {
                cancelled = true;
            };
        }

        if (typeof window.requestIdleCallback === 'function') {
            const id = window.requestIdleCallback(run);
            return () => {
                cancelled = true;
                window.cancelIdleCallback(id);
            };
        }

        const timer = setTimeout(run, 1000);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [enabled, idle, label, loader, value]);

    return value;
}
