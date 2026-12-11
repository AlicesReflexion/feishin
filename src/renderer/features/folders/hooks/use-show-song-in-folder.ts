import { useQueryClient } from '@tanstack/react-query';
import isElectron from 'is-electron';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { api } from '/@/renderer/api';
import { folderQueries } from '/@/renderer/features/folders/api/folder-api';
import {
    getSongFolderPath,
    isAbsoluteSongPath,
} from '/@/renderer/features/folders/utils/song-folder-path';
import { FILTER_KEYS } from '/@/renderer/features/shared/utils';
import { AppRoute } from '/@/renderer/router/routes';
import { useAuthStore } from '/@/renderer/store/auth.store';
import { setJsonSearchParam } from '/@/renderer/utils/query-params';
import { useResolvedSongPath } from '/@/renderer/utils/resolve-song-path';
import { closeAllModals } from '/@/shared/components/modal/modal';
import { toast } from '/@/shared/components/toast/toast';
import { ServerType, Song, SongListSort, SortOrder } from '/@/shared/types/domain-types';

const utils = isElectron() ? window.api.utils : null;

export const useShowSongInFolder = (song: Song | undefined) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const resolvedPath = useResolvedSongPath(song?.path);

    const showInFolder = async () => {
        if (!song || !resolvedPath) return;

        try {
            if (song._serverType !== ServerType.SUBSONIC || isAbsoluteSongPath(resolvedPath)) {
                await utils?.openItem(resolvedPath);
                return;
            }

            const serverId = song._serverId;
            // Queues saved before Subsonic parent IDs were retained need a fresh song.
            const track = song.folderId
                ? song
                : await api.controller.getSongDetail({
                      apiClientProps: { serverId },
                      query: { id: song.id },
                  });
            if (!track.folderId) throw new Error(t('error.missingSongFolder'));

            const folders = await getSongFolderPath(
                track.path || resolvedPath,
                track.folderId,
                (id) =>
                    queryClient.fetchQuery(
                        folderQueries.folder({
                            query: { id, sortBy: SongListSort.ID, sortOrder: SortOrder.ASC },
                            serverId,
                        }),
                    ),
            );
            if (useAuthStore.getState().currentServer?.id !== serverId) return;

            const params = setJsonSearchParam(
                new URLSearchParams(),
                FILTER_KEYS.FOLDER.FOLDER_PATH,
                folders,
            );
            closeAllModals();
            navigate({ pathname: AppRoute.LIBRARY_FOLDERS, search: params.toString() });
        } catch (error) {
            toast.error({ message: (error as Error).message, title: t('error.openError') });
        }
    };

    return { resolvedPath, showInFolder: utils ? showInFolder : null };
};
