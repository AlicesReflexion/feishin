import type { Composer, PieceMovement, PieceRecording } from '/@/shared/types/classical-types';
import type { Album, Song } from '/@/shared/types/domain-types';

import { CastMember, getCast } from '/@/renderer/features/classical/utils/programme';

// How a recording of a piece is listed on its page

export interface PieceVersion {
    album: Album;
    // "Süßmayr Edition", or who arranged it. Empty for an arrangement by nobody knows whom.
    arrangement: null | string;
    duration: number;
    id: string;
    // Whose version it is
    main: CastMember[];
    // If it is only one of the movements
    movement: null | string;
    // Those that are played, with null for all of it. None if it is a collection, whose pieces are played.
    movementIds: (null | string)[];
    others: CastMember[];
    songs: Song[];
    year: null | number;
}

const MAX_SOLOISTS = 2;
// Less than this of a piece tells nothing about its length
const MIN_SHARE = 0.6;

const getNames = (people: { name: string }[]) => people.map(({ name }) => name);

// An album of someone's music is often under their name, next to that of who plays it
export const getAlbumArtist = ({ albumArtistName, albumArtists }: Album, composerId?: string) =>
    getNames(albumArtists.filter(({ id }) => id !== composerId)).join(', ') || albumArtistName;

// A quartet, a pianist and a singer, or a conductor: the ones that a version is known by
const getMain = (cast: CastMember[], composerId?: string) => {
    const withRole = (...roles: CastMember['role'][]) =>
        cast.filter(({ role }) => roles.includes(role));
    const soloists = withRole('voice', 'instrument', 'performer');
    const isFew = soloists.length <= MAX_SOLOISTS;
    return (
        [
            cast.filter(({ artistId }) => artistId && artistId === composerId),
            withRole('ensemble'),
            isFew ? soloists : [],
            withRole('conductor'),
            withRole('orchestra'),
            withRole('choir'),
        ].find(({ length }) => length) ?? soloists.slice(0, MAX_SOLOISTS)
    );
};

const getArrangement = (parts: PieceRecording['songs'][number]['parts']) => {
    const part = parts.find(({ version }) => version);
    if (!part) return null;
    const { arrangers = [], note } = part.performed ?? {};
    // "Süßmayr Edition; choir and soprano solo", but not "catch-all for arrangements"
    const edition = note && !/catch.?all/i.test(note) ? note.split(';')[0] : '';
    return part.version === 'version' && edition ? edition : arrangers.join(', ');
};

export const toVersions = (
    recordings: PieceRecording[],
    pieceId: string,
    composer: Composer | null,
): PieceVersion[] =>
    recordings.map(({ album, songs }) => {
        const parts = songs.flatMap((song) =>
            song.parts.filter((part) => part.pieceId === pieceId),
        );
        const movements = new Map(parts.map(({ movementId, title }) => [movementId, title]));
        const cast = getCast(songs.flatMap(({ performers }) => performers)).filter(
            ({ role }) => role !== 'chorusmaster' && role !== 'concertmaster',
        );
        const main = getMain(cast, composer?.artist?.id);
        const albumArtist = getAlbumArtist(album, composer?.artist?.id);
        const recorded = songs.flatMap(
            ({ recordedFrom, recordedTo }) => recordedFrom ?? recordedTo ?? [],
        );
        return {
            album,
            arrangement: getArrangement(parts),
            duration: songs.reduce((sum, { song }) => sum + song.duration, 0),
            id: songs[0].song.id,
            main: main.length
                ? main
                : [{ artistId: null, labels: [], name: albumArtist, role: 'performer' }],
            movement: movements.size === 1 ? [...movements.values()][0] : null,
            movementIds: [...movements.keys()],
            others: cast.filter((member) => !main.includes(member)),
            songs: songs.map(({ song }) => song),
            year: Number(recorded.sort()[0]?.slice(0, 4)) || album.releaseYear || null,
        };
    });

// How much of them is played. An act is played if it is, or as far as its parts are.
const getShare = (movements: PieceMovement[], played: PieceVersion['movementIds']): number => {
    const starts = movements.flatMap(({ depth }, i) => (depth === movements[0].depth ? i : []));
    const shares = starts.map((start, i) => {
        const [movement, ...parts] = movements.slice(start, starts[i + 1]);
        if (played.includes(movement.id)) return 1;
        return parts.length ? getShare(parts, played) : 0;
    });
    return shares.reduce((sum, share) => sum + share, 0) / shares.length;
};

const getPlayedShare = (movements: PieceMovement[], played: PieceVersion['movementIds']) => {
    if (!movements.length) return 0;
    // Another version, like Süßmayr's of the Requiem, can have movements of its own
    const own = played.filter((id) => !movements.some((movement) => movement.id === id));
    const count = movements.filter(({ depth }) => depth === movements[0].depth).length;
    return getShare(movements, played) + own.length / count;
};

// How many minutes it usually takes. Excerpts don't count, and arrangements only if there is
// nothing else.
export const getUsualMinutes = (versions: PieceVersion[], movements: PieceMovement[] = []) => {
    const whole = versions.filter(
        ({ movementIds }) =>
            !movementIds.length ||
            movementIds.includes(null) ||
            getPlayedShare(movements, movementIds) >= MIN_SHARE,
    );
    const original = whole.filter(({ arrangement }) => arrangement === null);
    const durations = (original.length ? original : whole)
        .map(({ duration }) => duration)
        .sort((a, b) => a - b);
    if (!durations.length) return null;
    const minutes = durations[Math.floor((durations.length - 1) / 2)] / 60_000;
    return minutes > 30 ? Math.round(minutes / 5) * 5 : Math.max(1, Math.round(minutes));
};
