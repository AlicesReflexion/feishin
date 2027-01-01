import {
    Composer,
    Performance,
    Performer,
    Piece,
    PiecePart,
} from '/@/shared/types/classical-types';

// The librarySync extension: a copy of the whole library, and rows that replace those in it.
// The README of package library in Gonic describes all of it.

export interface AlbumRow {
    animatedCoverArt: null | string;
    artists: ArtistRef[];
    coverArt: null | string;
    created: number;
    discTitles: [number, string][];
    duration: number;
    genres: string[];
    id: string;
    lastFmGenres: null | string[];
    musicFolder: number;
    name: string;
    nameLatin: null | string;
    path: string;
    recordLabels: string[];
    releaseTypes: string[];
    songCount: number;
    version: null | string;
    year: null | number;
}
// With a name if they are credited by another one than their own
export type ArtistRef = [id: string, name: string] | string;
export interface ArtistRow {
    albumCount: number;
    coverArt: null | string;
    id: string;
    name: string;
    nameLatin: null | string;
    roles: string[];
    sortName: null | string;
    sortNameLatin: null | string;
}
export interface ComposerRow extends Omit<Composer, 'artist'> {
    artists: string[];
}
export interface GenreRow {
    albumCount: number;
    id: string;
    name: string;
    songCount: number;
}
export interface LibraryChanges {
    more: boolean;
    removed?: Partial<Record<string, string[]>>;
    revision: string;
    tables?: Partial<Record<string, Columns>>;
}
export interface LibraryFile {
    musicFolders: string[];
    revision: string;
    tables: Record<string, Columns>;
    version: number;
}
// How a song performs classical pieces. Its ID is that of the song.
export interface PerformanceRow extends Omit<Performance, 'parts' | 'performers'> {
    performers: (Omit<Performer, 'artistId'> & { artist: null | string })[];
    pieces: (Omit<PiecePart, 'movementId' | 'pieceId'> & {
        movement: null | string;
        piece: string;
    })[];
}
export type PieceRow = Omit<Piece, 'recordingCount'>;
// A song that is made from another one: `from` samples `to`, or covers it, and so on
export interface RelationRow {
    from: string;
    id: string;
    to: string;
    type: string;
}
export interface SongRow {
    albumGain: null | number;
    albumId: string;
    albumPeak: null | number;
    artists: ArtistRef[];
    bitRate: number;
    contentType: string;
    contributors: [role: string, artist: ArtistRef][];
    created: number;
    discNumber: null | number;
    duration: number;
    filename: string;
    genres: string[];
    id: string;
    ownCoverArt: boolean;
    size: number;
    title: string;
    titleLatin: null | string;
    track: null | number;
    trackGain: null | number;
    trackPeak: null | number;
    year: null | number;
}

export type TableName = keyof Rows;

export interface UserRow {
    id: string;
    rating: number;
    starred: null | number;
}

export interface UserSongRow extends UserRow {
    playCount: number;
    playDuration: number;
    played: null | number;
}

// Every column has all of its values, so row 1 is made of the second value of each
type Columns = Record<string, unknown[]>;

interface Rows {
    albums: AlbumRow;
    artists: ArtistRow;
    composers: ComposerRow;
    genres: GenreRow;
    performances: PerformanceRow;
    pieces: PieceRow;
    relations: RelationRow;
    songs: SongRow;
    userAlbums: UserRow;
    userArtists: UserRow;
    userSongs: UserSongRow;
}

const TABLE_NAMES: TableName[] = [
    'albums',
    'artists',
    'composers',
    'genres',
    'performances',
    'pieces',
    'relations',
    'songs',
    'userAlbums',
    'userArtists',
    'userSongs',
];

const USER_TABLES: Record<string, 'userAlbums' | 'userArtists' | undefined> = {
    al: 'userAlbums',
    ar: 'userArtists',
};

const isUserTable = (name: TableName) => name.startsWith('user');

const toRows = (columns: Columns) => {
    const names = Object.keys(columns);
    return columns.id.map((_, i) => {
        const row: Record<string, unknown> = {};
        for (const name of names) row[name] = columns[name][i];
        return row as { id: string };
    });
};

const toColumns = (rows: { id: string }[]): Columns => {
    const all = rows as Record<string, unknown>[];
    const columns: Columns = { id: [] };
    for (const name of Object.keys(all[0] ?? {})) columns[name] = all.map((row) => row[name]);
    return columns;
};

export class LibraryData {
    readonly musicFolders: string[];
    revision: string;
    readonly tables: { [T in TableName]: Map<string, Rows[T]> };
    // What the server said about the items the user changed since
    private readonly confirmed = new Map<string, undefined | UserRow>();
    private readonly versions = Object.fromEntries(TABLE_NAMES.map((name) => [name, 0])) as Record<
        TableName,
        number
    >;
    private readonly views = new Map<string, { query: string; value: unknown; version: number }>();

    constructor(file: LibraryFile) {
        this.musicFolders = file.musicFolders;
        this.revision = file.revision;
        this.tables = Object.fromEntries(
            TABLE_NAMES.map((name) => [
                name,
                new Map(toRows(file.tables[name]).map((row) => [row.id, row])),
            ]),
        ) as unknown as LibraryData['tables'];
    }

    // Returns the names of the tables that changed
    apply({ removed, revision, tables }: LibraryChanges): TableName[] {
        const changed = TABLE_NAMES.filter((name) => {
            const table = this.tables[name] as Map<string, { id: string }>;
            const rows = tables?.[name] ? toRows(tables[name]) : [];
            for (const row of rows) table.set(row.id, row);
            let gone = 0;
            for (const id of removed?.[name] ?? []) if (table.delete(id)) gone++;
            if (isUserTable(name)) {
                for (const { id } of rows) this.confirmed.delete(id);
                for (const id of removed?.[name] ?? []) this.confirmed.delete(id);
            }
            return rows.length + gone > 0;
        });
        for (const name of changed) this.versions[name]++;
        this.revision = revision;
        return changed;
    }

    // Where an item is on the server, or the name of an artist. Tells whether an ID still means the same.
    getPath(item: string): string | undefined {
        const song = this.tables.songs.get(item);
        const album = this.tables.albums.get(song?.albumId ?? item);
        if (!album) return this.tables.artists.get(item)?.name;
        const folder = this.musicFolders[album.musicFolder];
        return [folder, album.path, song?.filename].join('/');
    }

    // Stars and ratings show before the server has them. It only sends the row again with both.
    setUser(item: string, change: Partial<UserRow>) {
        const name = USER_TABLES[item.split('-')[0]] ?? 'userSongs';
        const table = this.tables[name] as Map<string, UserRow>;
        const empty = { id: item, rating: 0, starred: null };
        const plays = { playCount: 0, playDuration: 0, played: null };
        if (!this.confirmed.has(item)) this.confirmed.set(item, table.get(item));
        const row = table.get(item) ?? (name === 'userSongs' ? { ...empty, ...plays } : empty);
        table.set(item, { ...row, ...change });
        this.versions[name]++;
    }

    // Without what only shows. The revision stands for what the server said, and it doesn't mention a
    // star that was removed before it had either.
    toFile(): LibraryFile {
        const getRows = (name: TableName): { id: string }[] => {
            const rows = [...this.tables[name].values()];
            if (!this.confirmed.size || !isUserTable(name)) return rows;
            return rows.flatMap((row) =>
                this.confirmed.has(row.id) ? (this.confirmed.get(row.id) ?? []) : row,
            );
        };
        return {
            musicFolders: this.musicFolders,
            revision: this.revision,
            tables: Object.fromEntries(TABLE_NAMES.map((name) => [name, toColumns(getRows(name))])),
            version: 1,
        };
    }

    // Something made from these tables, like an index or a sorted list. Made again only after one
    // of them changed, or for another query.
    view<T>(key: string, tables: TableName[], make: () => T, query = ''): T {
        const version = tables.reduce((sum, name) => sum + this.versions[name], 0);
        let view = this.views.get(key);
        if (view?.version !== version || view.query !== query) {
            view = { query, value: make(), version };
            this.views.set(key, view);
        }
        return view.value as T;
    }
}
