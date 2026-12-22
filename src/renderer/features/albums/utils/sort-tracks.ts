import type { Song } from '/@/shared/types/domain-types';

// Record order; stable sort keeps the server order for untagged tracks
export const sortTracks = (songs: Song[]) =>
    [...songs].sort((a, b) => a.discNumber - b.discNumber || a.trackNumber - b.trackNumber);
