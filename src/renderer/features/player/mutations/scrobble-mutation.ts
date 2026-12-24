import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { MutationOptions } from '/@/renderer/lib/react-query';
import { HomeItem } from '/@/renderer/store';
import { incrementQueuePlayCount } from '/@/renderer/store/player.store';
import { AlbumListSort, ScrobbleArgs, ScrobbleResponse } from '/@/shared/types/domain-types';

export const useSendScrobble = (options?: MutationOptions) => {
    const queryClient = useQueryClient();

    return useMutation<ScrobbleResponse, AxiosError, ScrobbleArgs, null>({
        mutationFn: (args) => {
            return api.controller.scrobble({
                ...args,
                apiClientProps: { serverId: args.apiClientProps.serverId },
            });
        },
        mutationKey: ['scrobble'],
        onSuccess: (_data, variables) => {
            // Manually increment the play count for the song in the queue if scrobble was submitted
            if (variables.query.submission) {
                const serverId = variables.apiClientProps.serverId;
                incrementQueuePlayCount([variables.query.id]);

                // Invalidate the album detail query for the song's album
                if (variables.query.albumId) {
                    queryClient.invalidateQueries({
                        queryKey: queryKeys.albums.detail(serverId, {
                            id: variables.query.albumId,
                        }),
                    });
                }

                // Refresh the recently / most played carousels on the next visit to home
                for (const type of ['album', 'song']) {
                    for (const item of [HomeItem.RECENTLY_PLAYED, HomeItem.MOST_PLAYED]) {
                        queryClient.invalidateQueries({
                            queryKey: [serverId, 'home', type, item],
                            refetchType: 'none',
                        });
                    }
                }

                // The same for the pages of the album list in these orders
                for (const sortBy of [AlbumListSort.RECENTLY_PLAYED, AlbumListSort.PLAY_COUNT]) {
                    queryClient.invalidateQueries({
                        queryKey: [...queryKeys.albums.list(serverId), { sortBy }],
                        refetchType: 'none',
                    });
                }

                // Invalidate album artist top songs
                queryClient.invalidateQueries({
                    queryKey: queryKeys.albumArtists.topSongs(serverId),
                });

                // Invalidate album artist favorite songs
                queryClient.invalidateQueries({
                    queryKey: queryKeys.albumArtists.favoriteSongs(serverId),
                });
            }
        },
        ...options,
    });
};
