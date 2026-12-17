import './core';

import log from '/@/main/logger';

let platformFeaturesLoaded = false;

export const loadPlatformFeatures = (): void => {
    if (platformFeaturesLoaded) return;
    platformFeaturesLoaded = true;

    const loader =
        process.platform === 'linux'
            ? () => import('./linux')
            : process.platform === 'darwin'
              ? () => import('./darwin')
              : process.platform === 'win32'
                ? () => import('./win32')
                : null;

    loader?.().catch((error) => {
        log.error('Failed to load platform features', error);
    });
};
