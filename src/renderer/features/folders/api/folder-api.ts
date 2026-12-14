import { queryOptions } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { QueryHookArgs } from '/@/renderer/lib/react-query';
import { AlbumFileQuery, FolderQuery } from '/@/shared/types/domain-types';

export const folderQueries = {
    albumFiles: (args: QueryHookArgs<AlbumFileQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getAlbumFiles({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.folders.albumFiles(args.serverId, args.query.id),
            retry: false,
            staleTime: 60 * 1000,
            throwOnError: false,
            ...args.options,
        });
    },
    folder: (args: QueryHookArgs<FolderQuery>) => {
        return queryOptions({
            queryFn: ({ signal }) => {
                return api.controller.getFolder({
                    apiClientProps: { serverId: args.serverId, signal },
                    query: args.query,
                });
            },
            queryKey: queryKeys.folders.folder(args.serverId, args.query),
            ...args.options,
        });
    },
};
