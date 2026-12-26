import isElectron from 'is-electron';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import styles from './app-menu.module.css';

import { UpdateAvailableButton } from '/@/renderer/features/settings/components/update-available-button';
import { openSettingsModal } from '/@/renderer/features/settings/utils/open-settings-modal';
import { ServerSelector } from '/@/renderer/features/sidebar/components/server-selector';
import { openReleaseNotesModal } from '/@/renderer/release-notes-modal';
import { goBack } from '/@/renderer/router/back-closes-fullscreen';
import {
    useAppStore,
    useAppStoreActions,
    useCommandPalette,
    useHotkeySettings,
    useLatestVersion,
} from '/@/renderer/store';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Flex } from '/@/shared/components/flex/flex';
import sheet from '/@/shared/components/menu-sheet/menu-sheet.module.css';
import { toast } from '/@/shared/components/toast/toast';

const browser = isElectron() ? window.api.browser : null;
const utils = isElectron() ? window.api.utils : null;

const formatHotkey = (hotkey: string) =>
    hotkey
        .split('+')
        .map((key) =>
            key === 'mod'
                ? utils?.isMacOS()
                    ? 'Cmd'
                    : 'Ctrl'
                : key.charAt(0).toUpperCase() + key.slice(1),
        )
        .join(' ');

/** Goes in a dropdown with `data-band="full"`, for the server's name */
export const AppMenu = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const privateMode = useAppStore((state) => state.privateMode);
    const { setPrivateMode } = useAppStoreActions();
    const { open: openCommandPalette } = useCommandPalette();
    const { bindings } = useHotkeySettings();
    const { currentVersion } = useLatestVersion();
    const paletteHotkey = bindings.globalSearch.hotkey;

    const togglePrivateMode = () => {
        setPrivateMode(!privateMode);
        toast.info({
            message: t(privateMode ? 'form.privateMode.disabled' : 'form.privateMode.enabled'),
            title: t('form.privateMode.title'),
        });
    };

    return (
        <>
            <ServerSelector isBand />
            <DropdownMenu.Item onClick={openCommandPalette}>
                <span className={styles.withValue}>
                    {t('page.appMenu.commandPalette')}
                    {paletteHotkey && (
                        <>
                            <span className={sheet.leader} />
                            <span className={styles.hotkey}>{formatHotkey(paletteHotkey)}</span>
                        </>
                    )}
                </span>
            </DropdownMenu.Item>
            <DropdownMenu.Item onClick={goBack}>{t('page.appMenu.goBack')}</DropdownMenu.Item>
            <DropdownMenu.Item onClick={() => navigate(1)}>
                {t('page.appMenu.goForward')}
            </DropdownMenu.Item>
            <DropdownMenu.Divider />
            <DropdownMenu.Item onClick={() => openSettingsModal()}>
                {t('page.appMenu.settings')}
            </DropdownMenu.Item>
            <DropdownMenu.Item onClick={togglePrivateMode}>
                {t(privateMode ? 'page.appMenu.privateModeOff' : 'page.appMenu.privateModeOn')}
            </DropdownMenu.Item>
            <DropdownMenu.Divider />
            {browser && (
                <DropdownMenu.Item onClick={() => browser.devtools()}>
                    {t('page.appMenu.openBrowserDevtools')}
                </DropdownMenu.Item>
            )}
            <DropdownMenu.Item
                onClick={() =>
                    openReleaseNotesModal(t('common.newVersion', { version: currentVersion }))
                }
            >
                {t('page.appMenu.version', { version: currentVersion })}
            </DropdownMenu.Item>
            {browser && (
                <DropdownMenu.Item onClick={() => browser.quit()}>
                    {t('page.appMenu.quit')}
                </DropdownMenu.Item>
            )}
            <Flex justify="center">
                <UpdateAvailableButton />
            </Flex>
        </>
    );
};
