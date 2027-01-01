import { queryOptions } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { PieceSearchQuery } from '/@/shared/types/domain-types';

// Null without classical music. The copy of the library has no answer for a moment when it has lost
// the server, and a page shouldn't change its shape because of that.
const keepLast = (before: unknown, now: unknown) => now ?? before;

// All of it is local, so it is quick, and reported when it changes
const OPTIONS = { staleTime: 1000 * 60 * 60, structuralSharing: keepLast };

export const classicalQueries = {
    composer: (serverId: string, artistId: string) =>
        queryOptions({
            ...OPTIONS,
            queryFn: async ({ signal }) =>
                (await api.controller.getComposerWorks?.({
                    apiClientProps: { serverId, signal },
                    query: { id: artistId },
                })) ?? null,
            queryKey: queryKeys.classical.composer(serverId, artistId),
        }),
    piece: (serverId: string, pieceId: string) =>
        queryOptions({
            ...OPTIONS,
            queryFn: async ({ signal }) =>
                (await api.controller.getPiece?.({
                    apiClientProps: { serverId, signal },
                    query: { id: pieceId },
                })) ?? null,
            queryKey: queryKeys.classical.piece(serverId, pieceId),
        }),
    programme: (serverId: string, albumId: string) =>
        queryOptions({
            ...OPTIONS,
            queryFn: async ({ signal }) =>
                (await api.controller.getAlbumProgramme?.({
                    apiClientProps: { serverId, signal },
                    query: { id: albumId },
                })) ?? null,
            queryKey: queryKeys.classical.programme(serverId, albumId),
        }),
    search: (serverId: string, query: PieceSearchQuery) =>
        queryOptions({
            ...OPTIONS,
            gcTime: 1000 * 60,
            queryFn: async ({ signal }) =>
                (await api.controller.getPieceSearch?.({
                    apiClientProps: { serverId, signal },
                    query,
                })) ?? null,
            queryKey: queryKeys.classical.search(serverId, query),
        }),
    song: (serverId: string, songId: string) =>
        queryOptions({
            ...OPTIONS,
            queryFn: async ({ signal }) =>
                (await api.controller.getSongPieces?.({
                    apiClientProps: { serverId, signal },
                    query: { id: songId },
                })) ?? null,
            queryKey: queryKeys.classical.song(serverId, songId),
        }),
};
