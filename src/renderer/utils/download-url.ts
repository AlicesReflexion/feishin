import isElectron from 'is-electron';

import i18n from '/@/i18n/i18n';
import { api } from '/@/renderer/api';
import { logger } from '/@/renderer/utils/logger';
import { toast } from '/@/shared/components/toast/toast';

export const downloadUrl = (url: string | undefined) => {
    if (!url) {
        logger.warn('Skipped download with empty url');
        toast.error({ message: i18n.t('error.genericError') as string });
        return;
    }

    if (isElectron()) {
        window.api.utils.download(url);
    } else {
        window.open(url, '_blank');
    }
};

// The controller throws when the server is missing, so failures surface as a toast
export const downloadAlbumFile = (serverId: string, token: string) => {
    let url: string | undefined;

    try {
        url = api.controller.getAlbumFileDownloadUrl({
            apiClientProps: { serverId },
            query: { token },
        });
    } catch (error) {
        logger.error('Failed to build album file download url', { error, serverId });
        toast.error({ message: i18n.t('error.genericError') as string });
        return;
    }

    downloadUrl(url);
};
