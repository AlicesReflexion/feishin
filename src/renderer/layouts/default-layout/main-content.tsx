import clsx from 'clsx';
import { type ComponentType, type ReactNode, Suspense } from 'react';
import { Outlet } from 'react-router';

import styles from './main-content.module.css';

import { FullScreenOverlay } from '/@/renderer/layouts/default-layout/full-screen-overlay';
import { LeftSidebar } from '/@/renderer/layouts/default-layout/left-sidebar';
import { useGlobalExpanded } from '/@/renderer/store';
import { createLazyLoader, useLazyValue } from '/@/renderer/utils/lazy-loader';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { LibraryItem } from '/@/shared/types/domain-types';

type ExpandedPanelModules = {
    ExpandedListContainer: ComponentType<{ children: ReactNode }>;
    ExpandedListItem: ComponentType<{ item: any; itemType: LibraryItem }>;
};

const expandedModulesLoader = createLazyLoader<ExpandedPanelModules>(() =>
    Promise.all([
        import('/@/renderer/components/item-list/expanded-list-container'),
        import('/@/renderer/components/item-list/expanded-list-item'),
    ]).then(([containerMod, itemMod]) => ({
        ExpandedListContainer: containerMod.ExpandedListContainer,
        ExpandedListItem: itemMod.ExpandedListItem,
    })),
);

export const MainContent = ({ shell }: { shell?: boolean }) => {
    return (
        <div
            className={clsx(styles.mainContentContainer, { [styles.shell]: shell })}
            id="main-content"
        >
            {!shell && (
                <>
                    <FullScreenOverlay />
                    <LeftSidebar />
                </>
            )}
            <MainContentBody />
        </div>
    );
};

function GlobalExpandedPanel() {
    const globalExpanded = useGlobalExpanded();
    const modules = useLazyValue(expandedModulesLoader, {
        enabled: Boolean(globalExpanded),
        label: 'expanded list panel',
    });

    if (!globalExpanded || !modules) return null;

    const { ExpandedListContainer, ExpandedListItem } = modules;

    return (
        <ExpandedListContainer>
            <ExpandedListItem item={globalExpanded.item} itemType={globalExpanded.itemType} />
        </ExpandedListContainer>
    );
}

function MainContentBody() {
    return (
        <div className={styles.mainContentBody}>
            <div className={styles.mainContentBodyScroll}>
                <Suspense fallback={<Spinner container />}>
                    <Outlet />
                </Suspense>
            </div>
            <GlobalExpandedPanel />
        </div>
    );
}
