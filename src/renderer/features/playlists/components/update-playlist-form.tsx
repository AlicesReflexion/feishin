import { closeModal, ContextModalProps } from '@mantine/modals';
import { useTranslation } from 'react-i18next';

import { useUpdatePlaylist } from '/@/renderer/features/playlists/mutations/update-playlist-mutation';
import { useCurrentServer } from '/@/renderer/store';
import { Group } from '/@/shared/components/group/group';
import { ModalButton } from '/@/shared/components/modal/model-shared';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { toast } from '/@/shared/components/toast/toast';
import { useForm } from '/@/shared/hooks/use-form';
import { UpdatePlaylistBody, UpdatePlaylistQuery } from '/@/shared/types/domain-types';

export const UpdatePlaylistContextModal = ({
    id,
    innerProps,
}: ContextModalProps<{
    body: Partial<UpdatePlaylistBody>;
    query: UpdatePlaylistQuery;
}>) => {
    const { t } = useTranslation();
    const updateMutation = useUpdatePlaylist({});
    const server = useCurrentServer();
    const { body, query } = innerProps;

    const form = useForm<UpdatePlaylistBody>({
        initialValues: {
            // Not shown, but sent back so that saving does not change them
            comment: body?.comment || '',
            name: body?.name || '',
            public: body.public,
        },
    });

    const handleSubmit = form.onSubmit(async (values) => {
        if (!server?.id) return;

        try {
            await updateMutation.mutateAsync({
                apiClientProps: { serverId: server.id },
                body: values,
                query,
            });

            toast.success({
                message: t('form.editPlaylist.success'),
            });
            closeModal(id);
        } catch (err: any) {
            toast.error({
                message: err?.message,
                title: t('error.genericError'),
            });
        }
    });

    const isSaving = updateMutation.isPending;

    return (
        <form onSubmit={handleSubmit}>
            <Stack gap="md">
                <TextInput
                    data-autofocus
                    label={t('form.createPlaylist.input', {
                        context: 'name',
                    })}
                    required
                    {...form.getInputProps('name')}
                />
                <Group justify="flex-end">
                    <ModalButton disabled={isSaving} onClick={() => closeModal(id)}>
                        {t('common.cancel')}
                    </ModalButton>
                    <ModalButton
                        disabled={!form.values.name || isSaving}
                        loading={isSaving}
                        type="submit"
                        variant="filled"
                    >
                        {t('common.save')}
                    </ModalButton>
                </Group>
            </Stack>
        </form>
    );
};
