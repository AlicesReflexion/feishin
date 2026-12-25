import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import isElectron from 'is-electron';
import { useTranslation } from 'react-i18next';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { eventEmitter } from '/@/renderer/events/event-emitter';
import {
    applyFavoriteOptimisticUpdates,
    invalidateFavoriteLists,
    PreviousQueryData,
    restoreQueryData,
} from '/@/renderer/features/shared/mutations/favorite-optimistic-updates';
import { MutationHookArgs } from '/@/renderer/lib/react-query';
import { toast } from '/@/shared/components/toast/toast';
import { FavoriteArgs, FavoriteResponse, LibraryItem } from '/@/shared/types/domain-types';

const remote = isElectron() ? window.api.remote : null;

const deleteFavoriteMutationKey = ['set-favorite', false];

export const useDeleteFavorite = (args: MutationHookArgs) => {
    const { options } = args || {};
    const queryClient = useQueryClient();
    const { t } = useTranslation();

    return useMutation<FavoriteResponse, AxiosError, FavoriteArgs, PreviousQueryData[]>({
        mutationFn: (args) => {
            return api.controller.deleteFavorite({
                ...args,
                apiClientProps: { serverId: args.apiClientProps.serverId },
            });
        },
        mutationKey: deleteFavoriteMutationKey,
        onError: (_error, _variables, context) => {
            toast.show({
                message: _error.message,
                title: t('error.genericError') as string,
                type: 'error',
            });

            eventEmitter.emit('USER_FAVORITE', {
                favorite: true,
                id: _variables.query.id,
                itemType: _variables.query.type,
                serverId: _variables.apiClientProps.serverId,
            });
            // After the pages that are open, as they write into their lists too
            if (context) restoreQueryData(queryClient, context);
            invalidateFavoriteLists(queryClient, _variables);
        },
        onMutate: (variables) => {
            // Before the pages that are open change their lists, or it couldn't be taken back
            const context = applyFavoriteOptimisticUpdates(queryClient, variables, false);
            eventEmitter.emit('USER_FAVORITE', {
                favorite: false,
                id: variables.query.id,
                itemType: variables.query.type,
                serverId: variables.apiClientProps.serverId,
            });

            return context;
        },
        onSuccess: (_data, variables) => {
            invalidateFavoriteLists(queryClient, variables);
            if (variables.query.type === LibraryItem.SONG) {
                remote?.updateFavorite(
                    false,
                    variables.apiClientProps.serverId,
                    variables.query.id,
                );
            }
            if (
                variables.query.type === LibraryItem.SONG ||
                variables.query.type === LibraryItem.PLAYLIST_SONG ||
                variables.query.type === LibraryItem.QUEUE_SONG
            ) {
                queryClient.invalidateQueries({
                    queryKey: queryKeys.albumArtists.favoriteSongs(
                        variables.apiClientProps.serverId,
                    ),
                });
            }
        },
        ...options,
    });
};

export const useIsMutatingDeleteFavorite = () => {
    const mutatingCount = useIsMutating({ mutationKey: deleteFavoriteMutationKey });
    return mutatingCount > 0;
};
