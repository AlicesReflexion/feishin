import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import styles from './sidebar.module.css';

import { prefetchAlbumList } from '/@/renderer/features/albums/api/album-api';
import { useScanStatus } from '/@/renderer/features/shared/hooks/use-scan-status';
import { AppMenu } from '/@/renderer/features/titlebar/components/app-menu';
import { AppRoute } from '/@/renderer/router/routes';
import {
    useCommandPalette,
    useCurrentServer,
    useCurrentServerId,
    useHotkeyBindings,
} from '/@/renderer/store';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { AppIconSelection, Icon } from '/@/shared/components/icon/icon';

interface NavItemProps {
    activeIcon: AppIconSelection;
    icon: AppIconSelection;
    label: string;
    // Route prefixes that mark this item active; HOME matches exactly
    match: string[];
    to: string;
}

const isPathActive = (pathname: string, match: string[]) =>
    match.some((route) =>
        route === AppRoute.HOME
            ? pathname === route
            : pathname === route || pathname.startsWith(`${route}/`),
    );

const NavItem = ({ activeIcon, icon, label, match, to }: NavItemProps) => {
    const { pathname } = useLocation();
    const isActive = isPathActive(pathname, match);
    const serverId = useCurrentServerId();

    // Only All Albums is prefetched, on pointer-down intent
    const prefetch = () => {
        if (to === AppRoute.LIBRARY_ALBUMS && !isActive && serverId) prefetchAlbumList(serverId);
    };

    return (
        <Link
            aria-current={isActive ? 'page' : undefined}
            className={clsx(styles.navItem, { [styles.active]: isActive })}
            draggable={false}
            onPointerDown={prefetch}
            to={to}
        >
            <Icon
                fill={isActive ? 'inherit' : undefined}
                icon={isActive ? activeIcon : icon}
                size={20}
            />
            <span className={styles.label}>{label}</span>
        </Link>
    );
};

export const Sidebar = () => {
    const { t } = useTranslation();
    const { open } = useCommandPalette();
    const { isScanning } = useScanStatus();
    const server = useCurrentServer();
    const slashBound = Object.values(useHotkeyBindings()).some((binding) => binding.hotkey === '/');

    return (
        <div className={styles.container} id="left-sidebar">
            <button className={styles.search} onClick={open} type="button">
                <Icon icon="search" size={19} />
                <span className={styles.label}>{t('common.search')}</span>
                {!slashBound && (
                    <kbd aria-hidden="true" className={styles.kbd}>
                        /
                    </kbd>
                )}
            </button>
            <nav className={styles.nav}>
                <NavItem
                    activeIcon="homeFill"
                    icon="home"
                    label={t('page.sidebar.home')}
                    match={[AppRoute.HOME]}
                    to={AppRoute.HOME}
                />
                <NavItem
                    activeIcon="userFill"
                    icon="user"
                    label={t('page.sidebar.artists')}
                    match={[AppRoute.LIBRARY_ALBUM_ARTISTS, AppRoute.LIBRARY_ARTISTS]}
                    to={AppRoute.LIBRARY_ALBUM_ARTISTS}
                />
                <NavItem
                    activeIcon="albumFill"
                    icon="album"
                    label={t('page.sidebar.albums')}
                    match={[AppRoute.LIBRARY_ALBUMS]}
                    to={AppRoute.LIBRARY_ALBUMS}
                />
                <NavItem
                    activeIcon="layers"
                    icon="layers"
                    label={t('page.sidebar.compilations')}
                    match={[AppRoute.LIBRARY_COMPILATIONS]}
                    to={AppRoute.LIBRARY_COMPILATIONS}
                />
                <NavItem
                    activeIcon="track"
                    icon="track"
                    label={t('page.sidebar.tracks')}
                    match={[AppRoute.LIBRARY_TRACKS, AppRoute.LIBRARY_SONGS]}
                    to={AppRoute.LIBRARY_TRACKS}
                />
                <NavItem
                    activeIcon="layoutGridFill"
                    icon="layoutGrid"
                    label={t('page.sidebar.genres')}
                    match={[AppRoute.LIBRARY_GENRES]}
                    to={AppRoute.LIBRARY_GENRES}
                />
                <NavItem
                    activeIcon="folderFill"
                    icon="folder"
                    label={t('page.sidebar.folders')}
                    match={[AppRoute.LIBRARY_FOLDERS]}
                    to={AppRoute.LIBRARY_FOLDERS}
                />
            </nav>
            <DropdownMenu position="top-start">
                <DropdownMenu.Target>
                    <button className={styles.footer} type="button">
                        <Icon
                            animate={isScanning ? 'spin' : undefined}
                            icon={isScanning ? 'spinner' : 'settings'}
                        />
                        <span className={styles.label}>{server?.name ?? t('common.menu')}</span>
                    </button>
                </DropdownMenu.Target>
                <DropdownMenu.Dropdown>
                    <AppMenu />
                </DropdownMenu.Dropdown>
            </DropdownMenu>
        </div>
    );
};
