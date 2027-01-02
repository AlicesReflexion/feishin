import { QueryKey, queryOptions } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { queryKeys } from '/@/renderer/api/query-keys';
import { PieceSearchQuery } from '/@/shared/types/domain-types';

// All of it is local, so it is quick, and reported when it changes
const STALE_TIME = 1000 * 60 * 60;

// Null without classical music. While the copy of the library can't answer, as it has lost the server
// for a moment, the last answer still counts. A page shouldn't change its shape because of that.
const query = <T>(
    queryKey: QueryKey,
    ask: (signal: AbortSignal) => Promise<null | T | undefined> | undefined,
) =>
    queryOptions({
        // Servers without a copy give no answer at once, and no page should wait for that
        networkMode: 'always',
        queryFn: async ({ client, signal }): Promise<null | T> => {
            const answer = await ask(signal);
            return answer === undefined ? (client.getQueryData<T>(queryKey) ?? null) : answer;
        },
        queryKey,
        staleTime: STALE_TIME,
    });

export const classicalQueries = {
    composer: (serverId: string, artistId: string) =>
        query(queryKeys.classical.composer(serverId, artistId), (signal) =>
            api.controller.getComposerWorks?.({
                apiClientProps: { serverId, signal },
                query: { id: artistId },
            }),
        ),
    owned: (serverId: string) =>
        query(queryKeys.classical.owned(serverId), (signal) =>
            api.controller.getOwnedPieces?.({ apiClientProps: { serverId, signal } }),
        ),
    piece: (serverId: string, pieceId: string) =>
        query(queryKeys.classical.piece(serverId, pieceId), (signal) =>
            api.controller.getPiece?.({
                apiClientProps: { serverId, signal },
                query: { id: pieceId },
            }),
        ),
    pieceDescription: (serverId: string, pieceId: string) =>
        queryOptions({
            queryFn: ({ signal }) =>
                api.controller.getPieceDescription!({
                    apiClientProps: { serverId, signal },
                    query: { id: pieceId },
                }),
            queryKey: queryKeys.classical.pieceDescription(serverId, pieceId),
            // The server looks for it on the internet the first time
            refetchInterval: ({ state: { data, status } }) =>
                data?.retryAfter && !data.text && status !== 'error'
                    ? data.retryAfter * 1000
                    : false,
            retry: 1,
            staleTime: STALE_TIME,
        }),
    pieceMovements: (serverId: string, pieceId: string) =>
        queryOptions({
            queryFn: ({ signal }) =>
                api.controller.getPieceMovements!({
                    apiClientProps: { serverId, signal },
                    query: { id: pieceId },
                }),
            queryKey: queryKeys.classical.pieceMovements(serverId, pieceId),
            retry: 1,
            staleTime: STALE_TIME,
        }),
    pieceOpenings: (serverId: string, pieceId: string) =>
        queryOptions({
            queryFn: ({ signal }) =>
                api.controller.getPieceOpenings!({
                    apiClientProps: { serverId, signal },
                    query: { id: pieceId },
                }),
            queryKey: queryKeys.classical.pieceOpenings(serverId, pieceId),
            retry: 1,
            staleTime: STALE_TIME,
        }),
    programme: (serverId: string, albumId: string) =>
        query(queryKeys.classical.programme(serverId, albumId), (signal) =>
            api.controller.getAlbumProgramme?.({
                apiClientProps: { serverId, signal },
                query: { id: albumId },
            }),
        ),
    search: (serverId: string, search: PieceSearchQuery) => ({
        ...query(queryKeys.classical.search(serverId, search), (signal) =>
            api.controller.getPieceSearch?.({
                apiClientProps: { serverId, signal },
                query: search,
            }),
        ),
        // There is one for everything that was typed
        gcTime: 1000 * 60,
    }),
    song: (serverId: string, songId: string) =>
        query(queryKeys.classical.song(serverId, songId), (signal) =>
            api.controller.getSongPieces?.({
                apiClientProps: { serverId, signal },
                query: { id: songId },
            }),
        ),
};
