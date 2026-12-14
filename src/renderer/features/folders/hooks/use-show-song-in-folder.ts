import isElectron from 'is-electron';
import { useTranslation } from 'react-i18next';

import { useResolvedSongPath } from '/@/renderer/utils/resolve-song-path';
import { toast } from '/@/shared/components/toast/toast';
import { Song } from '/@/shared/types/domain-types';

export const useShowSongInFolder = (song: Song | undefined) => {
    const { t } = useTranslation();
    const resolvedPath = useResolvedSongPath(song?.path);

    if (!isElectron() || !resolvedPath || !/^(?:[a-z]:)?[\\/]/i.test(resolvedPath)) {
        return { resolvedPath, showInFolder: null };
    }

    const showInFolder = async () => {
        try {
            await window.api.utils.openItem(resolvedPath);
        } catch (error) {
            toast.error({ message: (error as Error).message, title: t('error.openError') });
        }
    };

    return { resolvedPath, showInFolder };
};
