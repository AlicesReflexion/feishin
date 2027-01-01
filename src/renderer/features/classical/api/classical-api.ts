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
    piece: (serverId: string, pieceId: string) =>
        query(queryKeys.classical.piece(serverId, pieceId), (signal) =>
            api.controller.getPiece?.({
                apiClientProps: { serverId, signal },
                query: { id: pieceId },
            }),
        ),
    programme: (serverId: string, albumId: string) =>
        query(queryKeys.classical.programme(serverId, albumId), (signal) =>
            api.controller.getAlbumProgramme?.({
                apiClientProps: { serverId, signal },
                query: { id: albumId },
            }),
        ),
    search: (serverId: string, search: PieceSearchQuery) =>
        query(queryKeys.classical.search(serverId, search), (signal) =>
            api.controller.getPieceSearch?.({
                apiClientProps: { serverId, signal },
                query: search,
            }),
        ),
    song: (serverId: string, songId: string) =>
        query(queryKeys.classical.song(serverId, songId), (signal) =>
            api.controller.getSongPieces?.({
                apiClientProps: { serverId, signal },
                query: { id: songId },
            }),
        ),
};
