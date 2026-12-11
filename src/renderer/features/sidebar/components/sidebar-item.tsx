import clsx from 'clsx';
import { memo, useEffect, useRef } from 'react';
import { Link, LinkProps, useLocation } from 'react-router';

import styles from './sidebar-item.module.css';

import { prefetchAlbumList } from '/@/renderer/features/albums/api/album-api';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { Button, ButtonProps } from '/@/shared/components/button/button';

const PREFETCH_HOVER_DELAY_MS = 80;

interface SidebarItemProps extends Omit<ButtonProps, 'component' | 'ref'> {
    to: LinkProps['to'];
}

export const SidebarItem = ({ children, className, to, ...props }: SidebarItemProps) => {
    const location = useLocation();
    const toPath = typeof to === 'string' ? to : to.pathname || '';
    const isActive = location.pathname === toPath;
    const serverId = useCurrentServerId();
    const prefetchTimerRef = useRef<null | ReturnType<typeof setTimeout>>(null);

    // Only All Albums is prefetched on hover / pointer-down intent
    const canPrefetch = toPath === AppRoute.LIBRARY_ALBUMS && !isActive && Boolean(serverId);

    const cancelPrefetch = () => {
        if (prefetchTimerRef.current) clearTimeout(prefetchTimerRef.current);
        prefetchTimerRef.current = null;
    };

    const prefetch = () => {
        cancelPrefetch();
        if (canPrefetch) prefetchAlbumList(serverId);
    };

    useEffect(() => cancelPrefetch, []);

    const handleLinkDragStart = (e: React.DragEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
    };

    return (
        <Button
            className={clsx(
                {
                    [styles.active]: isActive,
                    [styles.disabled]: props.disabled,
                    [styles.link]: true,
                    [styles.root]: true,
                },
                className,
            )}
            classNames={{
                inner: styles.inner,
                label: styles.label,
            }}
            component={Link}
            draggable={false}
            onDragStart={handleLinkDragStart}
            onMouseEnter={() => {
                if (!canPrefetch) return;
                cancelPrefetch();
                prefetchTimerRef.current = setTimeout(prefetch, PREFETCH_HOVER_DELAY_MS);
            }}
            onMouseLeave={cancelPrefetch}
            onPointerDown={prefetch}
            to={to}
            variant="subtle"
            {...props}
        >
            {children}
        </Button>
    );
};

export const MemoizedSidebarItem = memo(SidebarItem);
