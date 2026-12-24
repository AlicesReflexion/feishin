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
    genres: GenreRow;
    songs: SongRow;
    userAlbums: UserRow;
    userArtists: UserRow;
    userSongs: UserSongRow;
}

const TABLE_NAMES: TableName[] = [
    'albums',
    'artists',
    'genres',
    'songs',
    'userAlbums',
    'userArtists',
    'userSongs',
];

const MAX_VIEWS = 40;

const toRows = (columns: Columns) => {
    const names = Object.keys(columns);
    return columns.id.map((_, i) => {
        const row: Record<string, unknown> = {};
        for (const name of names) row[name] = columns[name][i];
        return row as { id: string };
    });
};

const toColumns = (rows: Iterable<{ id: string }>): Columns => {
    const all = [...rows] as Record<string, unknown>[];
    const columns: Columns = { id: [] };
    for (const name of Object.keys(all[0] ?? {})) columns[name] = all.map((row) => row[name]);
    return columns;
};

export class LibraryData {
    readonly musicFolders: string[];
    revision: string;
    readonly tables: { [T in TableName]: Map<string, Rows[T]> };
    private readonly versions = Object.fromEntries(TABLE_NAMES.map((name) => [name, 0])) as Record<
        TableName,
        number
    >;
    private readonly views = new Map<string, { value: unknown; version: number }>();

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
            return rows.length + gone > 0;
        });
        for (const name of changed) this.versions[name]++;
        this.revision = revision;
        return changed;
    }

    toFile(): LibraryFile {
        return {
            musicFolders: this.musicFolders,
            revision: this.revision,
            tables: Object.fromEntries(
                TABLE_NAMES.map((name) => [name, toColumns(this.tables[name].values())]),
            ),
            version: 1,
        };
    }

    // Something made from these tables, like an index or a sorted list. Made again only after one
    // of them changed.
    view<T>(key: string, tables: TableName[], make: () => T): T {
        const version = tables.reduce((sum, name) => sum + this.versions[name], 0);
        const known = this.views.get(key);
        // The last used ones are kept
        this.views.delete(key);
        const view = known?.version === version ? known : { value: make(), version };
        this.views.set(key, view);
        if (this.views.size > MAX_VIEWS) this.views.delete(this.views.keys().next().value!);
        return view.value as T;
    }
}
