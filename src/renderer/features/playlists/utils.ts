import { Album, LibraryItem, Song } from '/@/shared/types/domain-types';

export type PlaylistAlbumRow = Album & { _playlistSongs?: Song[] };

export function playlistSongsToAlbums(songs: Song[]): PlaylistAlbumRow[] {
    if (songs.length === 0) return [];

    const rows: PlaylistAlbumRow[] = [];
    let group: Song[] = [songs[0]];
    let prevAlbumId = songs[0].albumId;

    const pushRow = (song: Song, groupSongs: Song[]) => {
        const lastPlayedDates = groupSongs
            .map((s) => s.lastPlayedAt)
            .filter((d): d is string => d !== null);
        rows.push({
            _itemType: LibraryItem.ALBUM,
            _playlistSongs: groupSongs,
            _serverId: song._serverId,
            _serverType: song._serverType,
            albumArtistName: song.albumArtistName,
            albumArtists: song.albumArtists,
            artists: song.artists,
            blurHash: null,
            comment: song.comment,
            createdAt: song.createdAt,
            discs: null,
            dominantColor: null,
            duration: groupSongs.reduce((total, s) => total + s.duration, 0),
            explicitStatus: song.explicitStatus,
            gain: null,
            genres: song.genres,
            id: song.albumId,
            imageId: song.imageId,
            imageUrl: song.imageUrl,
            isCompilation: song.compilation,
            lastPlayedAt:
                lastPlayedDates.length > 0
                    ? lastPlayedDates.reduce((a, b) => (a > b ? a : b))
                    : null,
            mbzId: null,
            mbzReleaseGroupId: null,
            missing: null,
            name: song.album ?? '',
            originalDate: null,
            originalYear: null,
            participants: song.participants,
            peak: null,
            playCount: groupSongs.reduce((total, s) => total + s.playCount, 0),
            ratedAt: null,
            recordLabels: [],
            releaseDate: song.releaseDate,
            releaseType: null,
            releaseTypes: [],
            releaseYear: song.releaseYear,
            size: null,
            songCount: groupSongs.length,
            sortName: song.album ?? '',
            starredAt: null,
            tags: song.tags,
            thumbHash: null,
            trackYearRange: null,
            updatedAt: song.updatedAt,
            userFavorite: false,
            userRating: null,
            version: null,
        });
    };

    for (let i = 1; i < songs.length; i++) {
        const song = songs[i];
        if (song.albumId === prevAlbumId) {
            group.push(song);
        } else {
            pushRow(group[0], group);
            group = [song];
            prevAlbumId = song.albumId;
        }
    }
    pushRow(group[0], group);

    return rows;
}
