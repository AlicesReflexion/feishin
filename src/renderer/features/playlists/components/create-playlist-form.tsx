import { t } from 'i18next';
import { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useAddToPlaylist } from '/@/renderer/features/playlists/mutations/add-to-playlist-mutation';
import { useCreatePlaylist } from '/@/renderer/features/playlists/mutations/create-playlist-mutation';
import { useCurrentServer } from '/@/renderer/store';
import { hasFeature } from '/@/shared/api/utils';
import { Group } from '/@/shared/components/group/group';
import { closeAllModals, openModal } from '/@/shared/components/modal/modal';
import { ModalButton } from '/@/shared/components/modal/model-shared';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { toast } from '/@/shared/components/toast/toast';
import { useForm } from '/@/shared/hooks/use-form';
import { CreatePlaylistBody, Song } from '/@/shared/types/domain-types';
import { ServerFeature } from '/@/shared/types/features-types';

interface CreatePlaylistFormProps {
    onCancel: () => void;
    songs?: Song[];
}

export const CreatePlaylistForm = ({ onCancel, songs }: CreatePlaylistFormProps) => {
    const { t } = useTranslation();

    const createPlaylistMutation = useCreatePlaylist({});
    const addToPlaylistMutation = useAddToPlaylist({});

    const server = useCurrentServer();

    const form = useForm<CreatePlaylistBody>({
        initialValues: {
            comment: '',
            name: '',
            public: false,
        },
    });
    const handleSubmit = form.onSubmit((values) => {
        if (!server) return;

        createPlaylistMutation.mutate(
            {
                apiClientProps: { serverId: server.id },
                body: values,
            },
            {
                onError: (err) => {
                    toast.error({
                        message: err.message,
                        title: t('error.genericError'),
                    });
                },
                onSuccess: (data) => {
                    toast.success({
                        message: t('form.createPlaylist.success'),
                    });

                    handlePlaylistPrefilling(data?.id);

                    onCancel();
                },
            },
        );
    });

    const handlePlaylistPrefilling = (playlistId?: string) => {
        if (!songs || !playlistId) {
            return;
        }

        const allSongIds = songs.map((song) => song.id);

        addToPlaylistMutation.mutate(
            {
                apiClientProps: { serverId: server.id },
                body: { songId: allSongIds },
                query: { id: playlistId },
            },
            {
                onError: (err) => {
                    toast.error({
                        message: `${err.message}`,
                        title: t('error.genericError'),
                    });
                },
            },
        );
    };

    const isPublicDisplayed = hasFeature(server, ServerFeature.PUBLIC_PLAYLIST);
    const isSubmitDisabled = !form.values.name || createPlaylistMutation.isPending;

    return (
        <form onSubmit={handleSubmit}>
            <Stack>
                <TextInput
                    data-autofocus
                    label={t('form.createPlaylist.input', {
                        context: 'name',
                    })}
                    required
                    {...form.getInputProps('name')}
                />
                {isPublicDisplayed && (
                    <Switch
                        label={t('form.createPlaylist.input', {
                            context: 'public',
                        })}
                        {...form.getInputProps('public', {
                            type: 'checkbox',
                        })}
                    />
                )}
                <Group justify="flex-end">
                    <ModalButton onClick={onCancel} px="2xl" uppercase variant="subtle">
                        {t('common.cancel')}
                    </ModalButton>
                    <ModalButton
                        disabled={isSubmitDisabled}
                        loading={createPlaylistMutation.isPending}
                        type="submit"
                        variant="filled"
                    >
                        {t('common.create')}
                    </ModalButton>
                </Group>
            </Stack>
        </form>
    );
};

export const openCreatePlaylistModal = (e?: MouseEvent<HTMLButtonElement>) => {
    e?.stopPropagation();

    openModal({
        children: <CreatePlaylistForm onCancel={() => closeAllModals()} />,
        size: 'sm',
        title: t('form.createPlaylist.title'),
    });
};

export const openCreatePrefilledPlaylistModal = (
    songs?: Song[],
    e?: MouseEvent<HTMLButtonElement>,
) => {
    e?.stopPropagation();

    openModal({
        children: <CreatePlaylistForm onCancel={() => closeAllModals()} songs={songs} />,
        size: 'sm',
        title: t('form.createPrefilledPlaylist.title'),
    });
};
