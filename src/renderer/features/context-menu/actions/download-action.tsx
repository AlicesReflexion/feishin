import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '/@/renderer/api';
import { useCurrentServer } from '/@/renderer/store';
import { downloadUrl } from '/@/renderer/utils/download-url';
import { logger } from '/@/renderer/utils/logger';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';

interface DownloadActionProps {
    ids: string[];
}

export const DownloadAction = ({ ids }: DownloadActionProps) => {
    const { t } = useTranslation();
    const server = useCurrentServer();

    const onSelect = useCallback(async () => {
        try {
            for (const id of ids) {
                downloadUrl(
                    api.controller.getDownloadUrl({
                        apiClientProps: { serverId: server.id },
                        query: { id },
                    }),
                );
            }
        } catch (error) {
            logger.error('Failed to download items', { error });
        }
    }, [ids, server]);

    return (
        <ContextMenu.Item disabled={ids.length > 1} leftIcon="download" onSelect={onSelect}>
            {t('page.contextMenu.download')}
        </ContextMenu.Item>
    );
};
