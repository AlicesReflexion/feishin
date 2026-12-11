import isElectron from 'is-electron';
import { useEffect, useRef } from 'react';

const GARBAGE_COLLECTION_INTERVAL = 1000 * 60 * 5;

export const useGarbageCollection = () => {
    const intervalIdRef = useRef<NodeJS.Timeout | null>(null);

    const startInterval = () => {
        if (intervalIdRef.current) {
            clearInterval(intervalIdRef.current);
        }

        intervalIdRef.current = setInterval(() => {
            window.api?.utils?.forceGarbageCollection?.();
        }, GARBAGE_COLLECTION_INTERVAL);
    };

    // Run GC on an interval (never on navigation, which would drop warm caches)
    useEffect(() => {
        if (!isElectron()) {
            return;
        }

        startInterval();

        return () => {
            if (intervalIdRef.current) {
                clearInterval(intervalIdRef.current);
            }
        };
    }, []);
};
