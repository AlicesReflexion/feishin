import { type CSSProperties, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, type Location, useLocation } from 'react-router';

import styles from './sidebar.module.css';

import { prefetchAlbumList } from '/@/renderer/features/albums/api/album-api';
import { useScanStatus } from '/@/renderer/features/shared/hooks/use-scan-status';
import { AppMenu } from '/@/renderer/features/titlebar/components/app-menu';
import { AppRoute } from '/@/renderer/router/routes';
import { getSection, SECTIONS } from '/@/renderer/router/sections';
import {
    useCommandPalette,
    useCurrentServer,
    useCurrentServerId,
    useHotkeyBindings,
} from '/@/renderer/store';
import { hasFeature } from '/@/shared/api/utils';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';

const Nav = () => {
    const { t } = useTranslation();
    const location = useLocation();
    const server = useCurrentServer();
    const serverId = useCurrentServerId();
    const sections = SECTIONS.filter(
        (section) => !('feature' in section) || hasFeature(server, section.feature),
    );
    const section = sections.indexOf(SECTIONS[getSection(location.pathname)]);

    // The genres stay open where they were left. From there, the link leads to all of them.
    const isInGenres = sections[section]?.to === AppRoute.LIBRARY_GENRES;
    const [lastGenres, setLastGenres] = useState<Location>();
    if (isInGenres && lastGenres !== location) setLastGenres(location);

    // Without a section the pill fades out where it is, and a new one fades in at the next
    const [pill, setPill] = useState({ id: 0, place: section, section });
    if (pill.section !== section) {
        setPill({
            id: pill.section < 0 ? pill.id + 1 : pill.id,
            place: section < 0 ? pill.place : section,
            section,
        });
    }

    return (
        <nav className={styles.nav}>
            {sections.map(({ icon, label, to }, index) => {
                const left = to === AppRoute.LIBRARY_GENRES && !isInGenres && lastGenres;
                return (
                    <Link
                        aria-current={index === section ? 'page' : undefined}
                        className={styles.navItem}
                        draggable={false}
                        key={to}
                        // Only All Albums is prefetched, on pointer-down intent
                        onPointerDown={() => {
                            if (to === AppRoute.LIBRARY_ALBUMS && index !== section && serverId)
                                prefetchAlbumList(serverId);
                        }}
                        state={left ? { ...left.state, resumes: left.key } : undefined}
                        to={left ? left.pathname : to}
                    >
                        <Icon icon={icon} size={20} />
                        <span className={styles.label}>{t(label)}</span>
                    </Link>
                );
            })}
            {/* A window onto a second list in the active style, which stays in place behind it */}
            <div
                aria-hidden
                className={styles.pill}
                data-shown={section >= 0 || undefined}
                key={pill.id}
                style={{ '--place': pill.place } as CSSProperties}
            >
                <div className={styles.activeItems}>
                    {sections.map(({ icon, label, to }, index) => (
                        <div
                            className={styles.navItem}
                            data-active={index === section || undefined}
                            key={to}
                        >
                            <Icon fill="inherit" icon={icon} size={20} />
                            <span className={styles.label}>{t(label)}</span>
                        </div>
                    ))}
                </div>
            </div>
        </nav>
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
            <Nav />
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
                <DropdownMenu.Dropdown data-band={server && 'full'}>
                    <AppMenu />
                </DropdownMenu.Dropdown>
            </DropdownMenu>
        </div>
    );
};
