// Should follow a strict naming convention: "<FEATURE GROUP>_<FEATURE NAME>"
// For example: <FEATURE GROUP>: "Album", <FEATURE NAME>: "Files" = "ALBUM_FILES"
export enum ServerFeature {
    ALBUM_FILES = 'albumFiles',
    JUKEBOX = 'jukebox',
    LIBRARY_SYNC = 'librarySync',
    LYRICS_MULTIPLE_STRUCTURED = 'lyricsMultipleStructured',
    OS_FORM_POST = 'osFormPost',
    OS_TRANSCODE_DECISION = 'osTranscodeDecision',
    REPORT_PLAYBACK = 'reportPlayback',
    SERVER_PLAY_QUEUE = 'serverPlayQueue',
    TOP_SONGS_BY_ARTIST_ID = 'topSongsByArtistId',
}

export type ServerFeatures = Partial<Record<ServerFeature, number[]>>;
