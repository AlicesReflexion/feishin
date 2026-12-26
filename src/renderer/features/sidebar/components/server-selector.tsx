import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';

import styles from './server-selector.module.css';

import OpenSubsonicLogo from '/@/renderer/features/servers/assets/opensubsonic.png';
import { sharedQueries } from '/@/renderer/features/shared/api/shared-api';
import { useScanStatus } from '/@/renderer/features/shared/hooks/use-scan-status';
import { ServerSelectorItems } from '/@/renderer/features/sidebar/components/server-selector-items';
import { useCurrentServer } from '/@/renderer/store';
import { Box } from '/@/shared/components/box/box';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import sheet from '/@/shared/components/menu-sheet/menu-sheet.module.css';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';

// The band is as wide as the padding it sits in. Its own menu opens beside the whole app menu.
const APP_MENU_WIDTH = 288;
const BAND_WIDTH = 44;

export const ServerSelector = ({ isBand }: { isBand?: boolean }) => {
    const { t } = useTranslation();
    const currentServer = useCurrentServer();
    const { data: scanStatus, isScanning, isWatching } = useScanStatus();

    const { data: musicFolders } = useQuery(
        currentServer
            ? sharedQueries.musicFolders({ query: null, serverId: currentServer.id })
            : { enabled: false, queryKey: ['disabled'] },
    );

    if (!currentServer) {
        return null;
    }

    const selectedMusicFolders =
        musicFolders?.items.filter((folder) => currentServer.musicFolderId?.includes(folder.id)) ||
        [];

    const musicFolderDisplayText = (() => {
        if (selectedMusicFolders.length === 0) {
            return t('page.appMenu.noMusicFolder');
        }

        return selectedMusicFolders[0].name;
    })();

    const scanProgressParts: string[] = [];
    if (scanStatus?.count && scanStatus.count > 0) {
        scanProgressParts.push(t('common.scanItemCount', { count: scanStatus.count }));
    }
    if (scanStatus?.folderCount && scanStatus.folderCount > 0) {
        scanProgressParts.push(t('common.scanFolderCount', { count: scanStatus.folderCount }));
    }

    const scanStatusText =
        isWatching && isScanning
            ? [t('common.scanningLibrary'), ...scanProgressParts].filter(Boolean).join(' · ')
            : null;

    return (
        <DropdownMenu
            // Over the app menu when there is no room beside it
            middlewares={
                isBand ? { flip: false, shift: { crossAxis: true, padding: 8 } } : undefined
            }
            offset={isBand ? APP_MENU_WIDTH - BAND_WIDTH : 0}
            position="right-start"
            withinPortal={false}
        >
            <DropdownMenu.Target>
                {isBand ? (
                    <button className={clsx(sheet.band, styles.band)} type="button">
                        <span className={sheet.bandTitle}>{currentServer.name}</span>
                        <span className={sheet.bandSubtitle}>
                            {scanStatusText ?? musicFolderDisplayText}
                        </span>
                        <Icon icon="ellipsisVertical" size="sm" />
                    </button>
                ) : (
                    <div className={styles.popoverTarget}>
                        <Box className={styles.buttonContainer}>
                            <Group className={styles.buttonGroup} gap="sm">
                                <img className={styles.logo} src={OpenSubsonicLogo} />
                                <Stack className={styles.buttonStack} gap={2}>
                                    <Text fw={600} size="sm" truncate>
                                        {currentServer.name}
                                    </Text>
                                    <Text isMuted size="xs" truncate>
                                        {musicFolderDisplayText}
                                    </Text>
                                    {scanStatusText && (
                                        <Text isMuted size="xs" truncate>
                                            {scanStatusText}
                                        </Text>
                                    )}
                                </Stack>
                                <Icon icon="ellipsisVertical" size="sm" />
                            </Group>
                        </Box>
                    </div>
                )}
            </DropdownMenu.Target>
            <DropdownMenu.Dropdown miw="16rem">
                <ScrollArea className={styles.scrollArea}>
                    <ServerSelectorItems />
                </ScrollArea>
            </DropdownMenu.Dropdown>
        </DropdownMenu>
    );
};
