import type { Composer, PieceRecording } from '/@/shared/types/classical-types';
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
    main: string;
    // If it is only one of the movements
    movement: null | string;
    others: string[];
    songs: Song[];
    year: null | number;
}

const MAX_SOLOISTS = 2;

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
        const recorded = songs.flatMap(
            ({ recordedFrom, recordedTo }) => recordedFrom ?? recordedTo ?? [],
        );
        return {
            album,
            arrangement: getArrangement(parts),
            duration: songs.reduce((sum, { song }) => sum + song.duration, 0),
            id: songs[0].song.id,
            main: getNames(main).join(', ') || getAlbumArtist(album, composer?.artist?.id),
            movement: movements.size === 1 ? [...movements.values()][0] : null,
            others: getNames(cast.filter((member) => !main.includes(member))),
            songs: songs.map(({ song }) => song),
            year: Number(recorded.sort()[0]?.slice(0, 4)) || album.releaseYear || null,
        };
    });

// How many minutes it usually takes. Parts of it don't count, and arrangements only if there is
// nothing else.
export const getUsualMinutes = (versions: PieceVersion[]) => {
    const whole = versions.filter(({ movement }) => movement === null);
    const original = whole.filter(({ arrangement }) => arrangement === null);
    const durations = (original.length ? original : whole)
        .map(({ duration }) => duration)
        .sort((a, b) => a - b);
    if (!durations.length) return null;
    const minutes = durations[Math.floor((durations.length - 1) / 2)] / 60_000;
    return minutes > 30 ? Math.round(minutes / 5) * 5 : Math.max(1, Math.round(minutes));
};
