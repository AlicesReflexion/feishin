import isElectron from 'is-electron';
import React, { useEffect, useMemo } from 'react';

import { useItemImageUrl } from '/@/renderer/components/item-image/item-image';
import { lyricsMetadataToLrc } from '/@/renderer/features/lyrics/components/lyrics-export-form';
import { usePlayerEvents } from '/@/renderer/features/player/audio-player/hooks/use-player-events';
import {
    useIsRadioActive,
    useRadioPlayer,
} from '/@/renderer/features/radio/hooks/use-radio-player';
import {
    usePlaybackSettings,
    usePlayerData,
    usePlayerSong,
    usePlayerStore,
} from '/@/renderer/store';
import { LibraryItem, QueueSong } from '/@/shared/types/domain-types';
import { PlayerShuffle, PlayerType, ServerType } from '/@/shared/types/types';

const ipc = isElectron() ? window.api.ipc : null;
const utils = isElectron() ? window.api.utils : null;
const mpris = isElectron() ? window.api.mpris : null;
const isMprisPlatform = Boolean(utils?.isLinux() || utils?.isMacOS());
const isWindows = Boolean(utils?.isWindows());

export const useMPRIS = () => {
    const player = usePlayerStore();
    const currentSong = usePlayerSong();
    const isRadioActive = useIsRadioActive();
    const { metadata: radioMetadata, stationName } = useRadioPlayer();

    const imageUrl = useItemImageUrl({
        id: currentSong?.imageId || undefined,
        imageUrl: currentSong?.imageUrl,
        itemType: LibraryItem.SONG,
        type: 'itemCard',
    });

    const { nextSong, previousSong } = usePlayerData();
    const previousImageUrl = useItemImageUrl({
        id: previousSong?.imageId || undefined,
        imageUrl: previousSong?.imageUrl,
        itemType: LibraryItem.SONG,
        type: 'itemCard',
    });
    const nextImageUrl = useItemImageUrl({
        id: nextSong?.imageId || undefined,
        imageUrl: nextSong?.imageUrl,
        itemType: LibraryItem.SONG,
        type: 'itemCard',
    });

    const radioSong = useMemo((): QueueSong | undefined => {
        if (!isRadioActive) {
            return undefined;
        }

        const title = radioMetadata?.title || stationName || 'Radio';
        const artist = radioMetadata?.artist || stationName || null;
        const album = stationName || null;

        const radioId = `radio-${stationName || 'unknown'}`;

        return {
            _itemType: LibraryItem.SONG,
            _serverId: '',
            _serverType: ServerType.NAVIDROME,
            _uniqueId: radioId,
            album: album || null,
            albumArtistName: artist || '',
            albumArtists: artist
                ? [
                      {
                          id: '',
                          imageId: null,
                          imageUrl: null,
                          name: artist,
                          userFavorite: false,
                          userRating: null,
                      },
                  ]
                : [],
            albumId: '',
            artistName: artist || '',
            artists: artist
                ? [
                      {
                          id: '',
                          imageId: null,
                          imageUrl: null,
                          name: artist,
                          userFavorite: false,
                          userRating: null,
                      },
                  ]
                : [],
            bitDepth: null,
            bitRate: 0,
            blurHash: null,
            bpm: null,
            channels: null,
            codec: null,
            comment: null,
            compilation: null,
            container: null,
            createdAt: '',
            date: null,
            discNumber: 0,
            discSubtitle: null,
            duration: 0,
            explicitStatus: null,
            folderId: null,
            gain: null,
            genres: [],
            id: radioId,
            imageId: null,
            imageUrl: null,
            lastPlayedAt: null,
            libraryId: null,
            libraryName: null,
            lyrics: null,
            mbzAlbumId: null,
            mbzAlbumType: null,
            mbzRecordingId: null,
            mbzReleaseGroupId: null,
            mbzTrackId: null,
            missing: null,
            name: title,
            originalDate: null,
            originalYear: null,
            participants: null,
            path: null,
            peak: null,
            playCount: 0,
            releaseDate: null,
            releaseYear: null,
            sampleRate: null,
            size: 0,
            sortName: title,
            tags: null,
            thumbHash: null,
            trackNumber: 0,
            trackSubtitle: null,
            updatedAt: new Date().toISOString(),
            userFavorite: false,
            userRating: null,
            year: null,
        };
    }, [isRadioActive, radioMetadata, stationName]);

    useEffect(() => {
        if (!mpris) {
            return;
        }

        mpris?.requestPosition((data: { position: number }) => {
            player.mediaSeekToTimestamp(data.position);
        });

        mpris?.requestSeek((data: { offset: number }) => {
            player.mediaSkipForward(data.offset);
        });

        mpris?.requestToggleRepeat(() => {
            player.toggleRepeat();
        });

        mpris?.requestToggleShuffle(() => {
            player.toggleShuffle();
        });

        mpris?.requestVolume((data: { volume: number }) => {
            player.setVolume(data.volume);
        });

        return () => {
            ipc?.removeAllListeners('mpris-request-toggle-repeat');
            ipc?.removeAllListeners('mpris-request-toggle-shuffle');
            ipc?.removeAllListeners('request-position');
            ipc?.removeAllListeners('request-seek');
            ipc?.removeAllListeners('request-volume');
        };
    }, [player]);

    // Update MPRIS when song, imageUrl, or radio metadata changes
    useEffect(() => {
        if (!mpris) {
            return;
        }

        // Use radio song while a station is loaded (playing or paused)
        const songToUpdate = isRadioActive ? radioSong : currentSong;
        const imageUrlToUpdate = isRadioActive ? null : imageUrl;

        mpris?.updateSong(songToUpdate, imageUrlToUpdate);
    }, [currentSong, imageUrl, isRadioActive, radioSong]);

    // Windows serves artwork from memory, so have the previous/next covers ready before a skip
    useEffect(() => {
        if (!mpris || !isWindows || isRadioActive) {
            return;
        }

        mpris.prefetchArtwork([previousImageUrl, nextImageUrl].filter((url) => !!url) as string[]);
    }, [isRadioActive, nextImageUrl, previousImageUrl]);

    usePlayerEvents(
        {
            onCurrentSongChange: () => {
                // The effect above will handle the update when currentSong changes
            },
            onPlayerLyricsFetched: (properties) => {
                if (!mpris) {
                    return;
                }

                const formattedLyrics = lyricsMetadataToLrc(
                    properties.lyrics,
                    properties.offsetMs ?? 0,
                    properties.synced,
                );

                mpris?.updateLyrics(formattedLyrics);
            },
            onPlayerProgress: (properties) => {
                if (!mpris) {
                    return;
                }

                const timestamp = properties.timestamp;
                mpris?.updatePosition(timestamp);
            },
            onPlayerRepeat: (properties) => {
                if (!mpris) {
                    return;
                }

                mpris?.updateRepeat(properties.repeat);
            },
            onPlayerSeekToTimestamp: (properties) => {
                if (!mpris) {
                    return;
                }

                const timestamp = properties.timestamp;
                mpris?.updateSeek(timestamp);
            },
            onPlayerShuffle: (properties) => {
                if (!mpris) {
                    return;
                }

                const isShuffleEnabled = properties.shuffle !== PlayerShuffle.NONE;
                mpris?.updateShuffle(isShuffleEnabled);
            },
            onPlayerStatus: (properties) => {
                if (!mpris) {
                    return;
                }

                mpris?.updateStatus(properties.status);
            },
            onPlayerVolume: (properties) => {
                if (!mpris) {
                    return;
                }

                mpris?.updateVolume(properties.volume);
            },
        },
        [],
    );
};

const MPRISHookInner = () => {
    useMPRIS();
    return null;
};

export const MPRISHook = () => {
    const { mediaSession, type } = usePlaybackSettings();
    // On Windows with mpv, the main process forwards these updates to the system media controls
    const isWindowsMediaControls = isWindows && mediaSession && type === PlayerType.LOCAL;

    if (!mpris || !(isMprisPlatform || isWindowsMediaControls)) {
        return null;
    }

    return React.createElement(MPRISHookInner);
};
