import { Album, AlbumArtist, Song } from '/@/shared/types/domain-types';

// Classical music, as far as the server knows which songs perform which piece. Library/README.md of
// Gonic describes the values.

// The songs of an album in their order, with those that belong to the same piece together
export interface AlbumProgramme {
    composers: Composer[];
    // Those that are played, and the collections they are in
    pieces: Piece[];
    sections: ProgrammeSection[];
}
export interface Composer {
    // Null if the library only has them in a name like "Mozart, Süßmayr"
    artist: AlbumArtist | null;
    born: null | string;
    died: null | string;
    firstYear: null | number;
    id: string;
    lastYear: null | number;
    name: string;
    periods: string[];
    sortName: null | string;
}
export interface ComposerWorks {
    // Those of the recordings
    albums: Album[];
    composer: Composer;
    // Whether there are records that only name them, as they play their music themselves
    hasOwnRecords: boolean;
    pieces: Piece[];
    recordings: Record<string, RecordingSummary[] | undefined>;
}
// What the library has, with what it takes to sort it by who it is for and how long it is
export interface OwnedPiece extends Piece {
    // Those of the longest recording, each only once
    performers: Pick<Performer, 'plays' | 'role'>[];
    // Of the longest recording in seconds, as another one can be a single movement
    seconds: number;
}
export interface OwnedPieces {
    composers: Composer[];
    pieces: OwnedPiece[];
}
export interface Performance {
    // Of the song
    id: string;
    parts: PiecePart[];
    performers: Performer[];
    recordedAt: null | string;
    recordedFrom: null | string;
    recordedTo: null | string;
}
export interface Performer {
    artistId: null | string;
    name: string;
    plays: string[];
    role: PerformerRole;
    solo: boolean;
}
export type PerformerRole =
    | 'choir'
    | 'chorusmaster'
    | 'concertmaster'
    | 'conductor'
    | 'ensemble'
    | 'instrument'
    | 'orchestra'
    | 'performer'
    | 'voice';
export interface Piece {
    arrangers: string[];
    catalogue: null | string;
    coComposers: string[];
    composerId: string;
    firstYear: null | number;
    form: null | string;
    id: string;
    inLibrary: boolean;
    isCollection: boolean;
    key: null | string;
    lastYear: null | number;
    // Not if it is another version, a fragment, lost or doubtful
    listed: boolean;
    name: string;
    nameEnglish: null | string;
    nickname: null | string;
    note: null | string;
    number: null | number;
    opus: null | string;
    parentId: null | string;
    position: null | number;
    premiered: null | number;
    published: null | number;
    // How many the library has
    recordingCount: number;
    scoring: string[];
    set: null | string;
    status: string[];
    type: null | string;
    version: null | string;
    versionOf: null | string;
}
// The introduction of an article, maybe one about the collection that the piece is in
export interface PieceDescription {
    license: null | string;
    // In how many seconds the server knows more
    retryAfter: null | number;
    source: null | string;
    // Null if there is no article, or none yet
    text: null | string;
    title: null | string;
    url: null | string;
}
export interface PieceDetail {
    composer: Composer | null;
    // The collection it is in, or the original if it is another version of one
    original: null | Piece;
    parent: null | Piece;
    piece: Piece;
    recordings: PieceRecording[];
    // What is in the same collection, or in this one. Else the others of a numbered set.
    related: Piece[];
}
export interface PieceMovement {
    // How many parts it is in, like the act of an opera
    depth: number;
    id: string;
    key: null | string;
    numeral: null | string;
    title: string;
}
// The first bars, for Verovio to draw
export interface PieceOpening {
    format: 'mei' | 'pae';
    // Of the piece or a movement
    id: string;
    // Of another version, which can be in another key
    isOther: boolean;
    license: null | string;
    notation: string;
    source: null | string;
    url: null | string;
    // Null if it is the whole score
    voice: null | string;
}
// What a song plays of a piece. Without a movement, that is all of it.
export interface PiecePart {
    movementId: null | string;
    numeral: null | string;
    // What is really played, if it isn't the original
    performed: null | { arrangers: string[]; name: string; note: null | string };
    pieceId: string;
    title: null | string;
    version: null | string;
    // The parts the movement is in, like the act of an opera
    within: string[];
}
export interface PieceRecording {
    album: Album;
    // In the order they are on the album
    songs: (Performance & { song: Song })[];
}
export interface PiecesResponse {
    composers: Composer[];
    pieces: Piece[];
}
export interface ProgrammeSection {
    // None for songs that aren't classical, or that nobody knows the piece of
    pieceId: null | string;
    songs: Performance[];
}
export interface RecordingSummary {
    albumId: string;
    performers: string[];
    year: null | number;
}
