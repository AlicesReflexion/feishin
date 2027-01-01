import { useCallback, useRef } from 'react';

import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { usePlayerSong, usePlayerStatus } from '/@/renderer/store';
import { LibraryItem, Song } from '/@/shared/types/domain-types';
import { Play, PlayerStatus } from '/@/shared/types/types';

// What every row of an album needs, by its song. A click plays the whole album from there.
export const useTrackRows = (songs: Song[]) => {
    const { addToQueueByData, mediaTogglePlayPause } = usePlayer();
    const setFavorite = useSetFavorite();
    const currentSong = usePlayerSong();
    const isPlaying = usePlayerStatus() === PlayerStatus.PLAYING;

    const isCurrent = (song: Song) =>
        song.id === currentSong?.id && song._serverId === currentSong?._serverId;

    // Refs keep the callbacks stable so memoized rows skip re-rendering
    const songsRef = useRef(songs);
    const isCurrentRef = useRef(isCurrent);
    songsRef.current = songs;
    isCurrentRef.current = isCurrent;

    const onPlay = useCallback(
        (song: Song) => {
            if (isCurrentRef.current(song)) return mediaTogglePlayPause();
            addToQueueByData(songsRef.current, Play.NOW, song.id);
        },
        [addToQueueByData, mediaTogglePlayPause],
    );

    const onToggleFavorite = useCallback(
        (song: Song) =>
            setFavorite(song._serverId, [song.id], LibraryItem.SONG, !song.userFavorite),
        [setFavorite],
    );

    return (song: Song) => ({
        isCurrent: isCurrent(song),
        isPlaying: isCurrent(song) && isPlaying,
        onPlay,
        onToggleFavorite,
        song,
    });
};
