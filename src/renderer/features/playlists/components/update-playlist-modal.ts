import { openContextModal } from '@mantine/modals';

import i18n from '/@/i18n/i18n';
import { Playlist } from '/@/shared/types/domain-types';

export const openUpdatePlaylistModal = async (args: { playlist: Playlist }) => {
    const { playlist } = args;

    openContextModal({
        innerProps: {
            body: {
                comment: playlist?.description || undefined,
                name: playlist?.name,
                public: playlist?.public || false,
            },
            query: { id: playlist?.id },
        },
        modal: 'updatePlaylist',
        size: 'md',
        title: i18n.t('form.editPlaylist.title') as string,
    });
};
