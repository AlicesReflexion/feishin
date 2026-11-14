import { useQuery } from '@tanstack/react-query';

import { api } from '/@/renderer/api';
import { logger } from '/@/renderer/utils/logger';
import { QueueSong } from '/@/shared/types/domain-types';

// Format info lives in the first few KB of FLAC/WAV/AIFF/MP3/OGG and most MP4s. The margin
// covers tags and cover art placed before it; a truncated parse still returns what it found.
const HEADER_BYTES = 512 * 1024;

export type AudioFormat = { bitDepth: null | number; sampleRate: null | number };

// Reads bit depth and sample rate from the start of the original file, since Subsonic servers
// often do not report them. Fetched apart from playback so it also works while casting.
const fetchAudioFormat = async (
    serverId: string,
    id: string,
    signal: AbortSignal,
): Promise<AudioFormat | null> => {
    const url = api.controller.getDownloadUrl({ apiClientProps: { serverId }, query: { id } });
    if (!url) return null;

    const controller = new AbortController();
    signal.addEventListener('abort', () => controller.abort());

    try {
        const res = await fetch(url, {
            headers: { Range: `bytes=0-${HEADER_BYTES - 1}` },
            signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

        // The server may ignore Range, so stop reading once enough has arrived.
        const reader = res.body.getReader();
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        let size = 0;
        while (size < HEADER_BYTES) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            size += value.length;
        }
        controller.abort();

        const { parseBlob } = await import('music-metadata');
        const { format } = await parseBlob(
            new Blob(chunks, { type: res.headers.get('content-type') ?? undefined }),
            { duration: false, skipCovers: true, skipPostHeaders: true },
        );

        return {
            bitDepth: format.bitsPerSample ?? null,
            sampleRate: format.sampleRate ?? null,
        };
    } catch (error) {
        if (!signal.aborted) logger.warn('Failed to read audio format from file', { error, id });
        return null;
    } finally {
        controller.abort();
    }
};

export const useAudioFormat = (song: QueueSong | undefined, enabled: boolean): AudioFormat => {
    const { data } = useQuery({
        enabled: enabled && Boolean(song?._serverId && song?.id),
        queryFn: ({ signal }) => fetchAudioFormat(song!._serverId, song!.id, signal),
        queryKey: [song?._serverId, 'audio-format', song?.id] as const,
        retry: false,
        staleTime: Infinity,
    });

    // Fall back to what the server reported if the file could not be read.
    return {
        bitDepth: data?.bitDepth ?? song?.bitDepth ?? null,
        sampleRate: data?.sampleRate ?? song?.sampleRate ?? null,
    };
};
