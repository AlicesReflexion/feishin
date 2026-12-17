import { AnimatePresence } from 'motion/react';
import { type ComponentType, createElement } from 'react';

import { useFullScreenPlayerStore } from '/@/renderer/store';
import { createLazyLoader, useLazyValue } from '/@/renderer/utils/lazy-loader';

const fullScreenPlayerLoader = createLazyLoader<ComponentType>(() =>
    import('/@/renderer/features/player/components/full-screen-player').then(
        (module) => module.FullScreenPlayer,
    ),
);

export const FullScreenOverlay = () => {
    const { expanded: isFullScreenPlayerExpanded } = useFullScreenPlayerStore();
    const Player = useLazyValue(fullScreenPlayerLoader, {
        enabled: isFullScreenPlayerExpanded,
        idle: true,
        label: 'full screen player',
    });

    return (
        <AnimatePresence initial={false}>
            {isFullScreenPlayerExpanded && Player && createElement(Player)}
        </AnimatePresence>
    );
};
