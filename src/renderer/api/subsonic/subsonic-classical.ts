import { askLibrary } from '/@/renderer/api/subsonic/library/local-library';
import { RawMovements, toMovements } from '/@/renderer/api/subsonic/subsonic-movements';
import { getServerUrl } from '/@/renderer/utils/normalize-server-url';
import { ssNormalize } from '/@/shared/api/subsonic/subsonic-normalize';
import {
    AlbumProgramme,
    Composer,
    ComposerWorks,
    OwnedPieces,
    Performance,
    PieceDescription,
    PieceDetail,
    PieceOpening,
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

export const getSubsonicOwnedPieces: InternalControllerEndpoint['getOwnedPieces'] = async ({
    apiClientProps: { server },
}) => withComposers(server, await ask<WithRawComposers<OwnedPieces>>(server, 'ownedPieces', {}));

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

// These would make the copy of the library too big, so the server has them, in a form of their own
const askServer = async <T>(
    server: Server,
    endpoint: string,
    id: string,
    signal?: AbortSignal,
): Promise<T> => {
    const url = getServerUrl(server);
    if (!server || !url) throw new Error('No server');
    const query = new URLSearchParams({ c: 'Feishin', f: 'json', id, v: '1.13.0' });
    const response = await fetch(`${url}/rest/${endpoint}?${server.credential}&${query}`, {
        signal,
    });
    const answer = await response.json();
    const error = answer['subsonic-response'];
    if (!response.ok || error) throw new Error(error?.error?.message ?? response.statusText);
    return answer;
};

export const getSubsonicPieceDescription: InternalControllerEndpoint['getPieceDescription'] =
    async ({ apiClientProps: { server, signal }, query }) => {
        const answer = await askServer<Partial<PieceDescription>>(
            server,
            'getPieceDescription',
            query.id,
            signal,
        );
        return {
            license: answer.license ?? null,
            retryAfter: answer.retryAfter ?? null,
            source: answer.source ?? null,
            text: answer.text || null,
            title: answer.title ?? null,
            url: answer.url ?? null,
        };
    };

export const getSubsonicPieceMovements: InternalControllerEndpoint['getPieceMovements'] = async ({
    apiClientProps: { server, signal },
    query,
}) => {
    const { tables } = await askServer<{ tables: { movements: RawMovements } }>(
        server,
        'getPieceMovements',
        query.id,
        signal,
    );
    return toMovements(tables.movements);
};

export const getSubsonicPieceOpenings: InternalControllerEndpoint['getPieceOpenings'] = async ({
    apiClientProps: { server, signal },
    query,
}) => {
    const { incipits } = await askServer<{
        incipits: (Partial<PieceOpening> & { id: string })[];
    }>(server, 'getPieceIncipits', query.id, signal);
    return incipits.flatMap(({ format, id, isOther, license, notation, source, url, voice }) =>
        notation && (format === 'mei' || format === 'pae')
            ? [
                  {
                      format,
                      id,
                      isOther: !!isOther,
                      license: license ?? null,
                      notation,
                      source: source ?? null,
                      url: url ?? null,
                      voice: voice ?? null,
                  },
              ]
            : [],
    );
};
