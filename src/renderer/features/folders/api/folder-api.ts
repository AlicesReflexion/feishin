import { queryOptions } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { QueryHookArgs } from '/@/renderer/lib/react-query';
import { AlbumFileQuery, FolderQuery } from '/@/shared/types/domain-types';

// Leave room for artwork and playback even when an album spans many directories.
const MAX_FILE_REQUESTS = 3;
const waiting: Array<() => void> = [];
let active = 0;

export const folderQueries = {
    albumFiles: (args: QueryHookArgs<AlbumFileQuery>) => {
        return queryOptions({
            queryFn: async ({ signal }) => {
                if (active < MAX_FILE_REQUESTS) active++;
                else await new Promise<void>((resolve) => waiting.push(resolve));

                try {
                    signal.throwIfAborted();
                    return await api.controller.getAlbumFiles({
                        apiClientProps: { serverId: args.serverId, signal },
                        query: args.query,
                    });
                } finally {
                    const next = waiting.shift();
                    if (next) next();
                    else active--;
                }
            },
            queryKey: queryKeys.folders.albumFiles(args.serverId, args.query.id),
            retry: false,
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
