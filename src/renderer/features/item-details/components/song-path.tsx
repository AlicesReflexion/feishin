import { useTranslation } from 'react-i18next';

import { useShowSongInFolder } from '/@/renderer/features/folders/hooks/use-show-song-in-folder';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { CopyButton } from '/@/shared/components/copy-button/copy-button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Text } from '/@/shared/components/text/text';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';
import { Song } from '/@/shared/types/domain-types';

export const SongPath = ({ song }: { song: Song }) => {
    const { t } = useTranslation();
    const { resolvedPath, showInFolder } = useShowSongInFolder(song);

    if (!resolvedPath) return null;

    return (
        <Group>
            <CopyButton timeout={2000} value={resolvedPath}>
                {({ copied, copy }) => (
                    <Tooltip
                        label={t(
                            copied ? 'page.itemDetail.copiedPath' : 'page.itemDetail.copyPath',
                            {},
                        )}
                        withinPortal
                    >
                        <ActionIcon onClick={copy} variant="transparent">
                            {copied ? <Icon icon="check" /> : <Icon icon="clipboardCopy" />}
                        </ActionIcon>
                    </Tooltip>
                )}
            </CopyButton>
            {showInFolder && (
                <Tooltip label={t('page.itemDetail.openFile')} withinPortal>
                    <ActionIcon icon="externalLink" onClick={showInFolder} variant="transparent" />
                </Tooltip>
            )}
            <Text style={{ userSelect: 'all' }}>{resolvedPath}</Text>
        </Group>
    );
};
