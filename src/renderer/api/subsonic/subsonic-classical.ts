import { askLibrary } from '/@/renderer/api/subsonic/library/local-library';
import { ssNormalize } from '/@/shared/api/subsonic/subsonic-normalize';
import {
    AlbumProgramme,
    Composer,
    ComposerWorks,
    Performance,
    PieceDetail,
    PiecesResponse,
} from '/@/shared/types/classical-types';
import {
    InternalControllerEndpoint,
    ServerListItemWithCredential,
} from '/@/shared/types/domain-types';

// Only the copy of the library knows about pieces and composers. Null means that there is nothing, and
// undefined that there is no copy to ask, which can be over in a moment.

type RawAlbum = Parameters<typeof ssNormalize.album>[0];
type RawComposer = Omit<Composer, 'artist'> & {
    artist: null | Parameters<typeof ssNormalize.albumArtist>[0];
};
type RawSong = Performance & { song: Parameters<typeof ssNormalize.song>[0] };
type Server = null | ServerListItemWithCredential;
type WithRawComposers<T> = Omit<T, 'composers'> & { composers: RawComposer[] };

const ask = async <T>(
    server: Server,
    endpoint: string,
    params: Record<string, string[]>,
): Promise<null | T | undefined> => {
    const answer = server && (await askLibrary(server, endpoint, params));
    return answer ? (answer.body.value as null | T) : undefined;
};

const toComposer = (server: Server, composer: RawComposer): Composer => ({
    ...composer,
    artist: composer.artist && ssNormalize.albumArtist(composer.artist, server),
});

const withComposers = <T>(server: Server, answer: null | undefined | WithRawComposers<T>) =>
    answer && {
        ...answer,
        composers: answer.composers.map((composer) => toComposer(server, composer)),
    };

export const getSubsonicProgramme: InternalControllerEndpoint['getAlbumProgramme'] = async ({
    apiClientProps: { server },
    query,
}) =>
    withComposers(
        server,
        await ask<WithRawComposers<AlbumProgramme>>(server, 'programme', { id: [query.id] }),
    );

export const getSubsonicSongPieces: InternalControllerEndpoint['getSongPieces'] = async ({
    apiClientProps: { server },
    query,
}) =>
    withComposers(
        server,
        await ask<WithRawComposers<PiecesResponse>>(server, 'songPieces', { id: [query.id] }),
    );

export const searchSubsonicPieces: InternalControllerEndpoint['getPieceSearch'] = async ({
    apiClientProps: { server },
    query,
}) =>
    withComposers(
        server,
        await ask<WithRawComposers<PiecesResponse>>(server, 'pieceSearch', {
            count: [String(query.limit)],
            query: [query.query],
        }),
    );

export const getSubsonicPiece: InternalControllerEndpoint['getPiece'] = async ({
    apiClientProps: { server },
    query,
}) => {
    const answer = await ask<
        Omit<PieceDetail, 'composer' | 'recordings'> & {
            composer: null | RawComposer;
            recordings: { album: RawAlbum; songs: RawSong[] }[];
        }
    >(server, 'piece', { id: [query.id] });
    return (
        answer && {
            ...answer,
            composer: answer.composer && toComposer(server, answer.composer),
            recordings: answer.recordings.map(({ album, songs }) => ({
                album: ssNormalize.album(album, server),
                songs: songs.map((song) => ({
                    ...song,
                    song: ssNormalize.song(song.song, server),
                })),
            })),
        }
    );
};

export const getSubsonicComposerWorks: InternalControllerEndpoint['getComposerWorks'] = async ({
    apiClientProps: { server },
    query,
}) => {
    const answer = await ask<
        Omit<ComposerWorks, 'albums' | 'composer'> & { albums: RawAlbum[]; composer: RawComposer }
    >(server, 'composerWorks', { id: [query.id] });
    return (
        answer && {
            ...answer,
            albums: answer.albums.map((album) => ssNormalize.album(album, server)),
            composer: toComposer(server, answer.composer),
        }
    );
};
