import { execFile, spawn } from 'node:child_process';
import { open, rm } from 'node:fs/promises';
import { promisify } from 'node:util';

// What Google Cast devices play: https://developers.google.com/cast/docs/media
// The first name of FFmpeg's format is enough to tell the containers apart.
const PLAYABLE: Record<string, string> = {
    'aac/aac': 'audio/aac',
    'flac/flac': 'audio/flac',
    'mov/aac': 'audio/mp4',
    'mp3/mp3': 'audio/mpeg',
    'ogg/opus': 'audio/ogg; codecs=opus',
    'ogg/vorbis': 'audio/ogg; codecs=vorbis',
    'wav/pcm_s16le': 'audio/wav',
    'wav/pcm_s24le': 'audio/wav',
};
// Google promises 96 kHz, but groups of Nest speakers seem to drop such tracks after a second.
const MAX_SAMPLE_RATE = 48000;

export interface Probe {
    // Missing if speakers can't play the file.
    contentType?: string;
    seconds: number;
}

export async function probe(url: string): Promise<Probe> {
    const { stdout } = await promisify(execFile)(
        'ffprobe',
        [
            ...['-v', 'error', '-select_streams', 'a:0', '-of', 'json', '-show_entries'],
            'stream=codec_name,sample_rate,channels:format=duration,format_name',
            url,
        ],
        { timeout: 10000, windowsHide: true },
    );
    const { format, streams } = JSON.parse(stdout);
    const stream = streams?.[0];
    if (!stream) throw new Error('No audio in the file');
    const playable =
        stream.channels <= 2 && Number(stream.sample_rate) <= MAX_SAMPLE_RATE
            ? PLAYABLE[`${format.format_name.split(',')[0]}/${stream.codec_name}`]
            : undefined;
    return { contentType: playable, seconds: Number(format.duration) || 0 };
}

// Speakers only seek in a file whose size they are told up front. At a constant bitrate that can be
// estimated, and what is left at the end is filled with an element that players skip. WebM has the
// length of the track in its header, whereas in Ogg players look for it at the end, and so wait
// for the whole track.
const RATE = 48000;
const PACKET_BYTES = 800 + 7; // 20 ms at 320 kbps, and its header
const PACKETS_PER_SECOND = 50;
const SECOND_BYTES = PACKET_BYTES * PACKETS_PER_SECOND + 64; // with a cluster and its cue
const HEADER_BYTES = 4096;
// How much shorter than announced a track can be before it counts as cut off.
const MISSING_SECONDS = 2;

export type OpusFile = ReturnType<typeof transcodeToOpus>;

// Writes the track to a file, from which it can be read while FFmpeg is still at it.
export function transcodeToOpus(url: string, seconds: number, path: string) {
    const size = HEADER_BYTES + Math.ceil(seconds + 1) * SECOND_BYTES;
    const opened = open(path, 'w+');
    let written = 0;
    let failure: Error | undefined;
    let waiting: (() => void)[] = [];
    const wake = () => {
        for (const resume of waiting) resume();
        waiting = [];
    };

    const ffmpeg = spawn(
        'ffmpeg',
        [
            ...['-v', 'error', '-nostdin'],
            // Picks up where it was if the connection to the music server breaks.
            ...(url.startsWith('http') ? ['-reconnect', '1', '-reconnect_delay_max', '5'] : []),
            ...['-i', url, '-map', '0:a:0', '-map_metadata', '-1'],
            ...['-af', `aresample=${RATE},atrim=end=${seconds}`, '-ac', '2'],
            ...['-c:a', 'libopus', '-b:a', '320k', '-vbr', 'off', '-frame_duration', '20'],
            // The same bytes each time, in case a speaker goes on in a second transcode.
            ...['-fflags', '+bitexact', '-flags:a', '+bitexact'],
            ...['-metadata:s:a:0', `DURATION=${toTimestamp(seconds)}`, '-f', 'webm', 'pipe:1'],
        ],
        { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
    );
    let stderr = '';
    ffmpeg.stderr.on('data', (data) => (stderr = (stderr + data).slice(-2000)));
    ffmpeg.once('error', (error) => (failure ??= error));

    const done = (async () => {
        try {
            const file = await opened;
            // Always with a position: on Windows, reads move the one that is used without.
            for await (const chunk of ffmpeg.stdout) {
                await file.write(chunk, 0, chunk.length, written);
                written += chunk.length;
                wake();
            }
            const left = size - written;
            const expected = HEADER_BYTES + (1 + MISSING_SECONDS) * SECOND_BYTES;
            if (left < 9 || left > expected + seconds * 64) {
                throw new Error(`FFmpeg wrote ${written} of ${size} bytes. ${stderr}`);
            }
            if (failure) throw failure;
            await file.write(voidHeader(left), 0, 9, written);
            await file.truncate(size);
            written = size;
        } catch (error) {
            failure ??= error as Error;
            throw failure;
        } finally {
            wake();
        }
    })();
    done.catch(() => {});

    async function* read(start: number, end: number) {
        const file = await opened;
        let position = start;
        while (position <= end) {
            const length = Math.min(written, end + 1) - position;
            if (length <= 0) {
                if (failure) throw failure;
                await new Promise<void>((resolve) => waiting.push(resolve));
                continue;
            }
            const buffer = Buffer.allocUnsafe(Math.min(length, 1 << 16));
            const { bytesRead } = await file.read(buffer, 0, buffer.length, position);
            if (!bytesRead) throw new Error('The transcoded file is shorter than it should be');
            position += bytesRead;
            yield buffer.subarray(0, bytesRead);
        }
    }

    return {
        done,
        read,
        async remove() {
            failure ??= new Error('Stopped');
            ffmpeg.kill();
            await done.catch(() => {});
            await opened.then((file) => file.close()).catch(() => {});
            await rm(path, { force: true });
        },
        size,
    };
}

function toTimestamp(seconds: number) {
    const two = (value: number) => String(Math.floor(value)).padStart(2, '0');
    const fraction = (seconds % 1).toFixed(6).slice(2);
    return `${two(seconds / 3600)}:${two((seconds / 60) % 60)}:${two(seconds % 60)}.${fraction}`;
}

// An EBML Void element that takes up `length` bytes in all. Its size field is 8 bytes long.
function voidHeader(length: number) {
    const header = Buffer.alloc(9);
    header[0] = 0xec;
    header[1] = 0x01;
    header.writeUIntBE(length - 9, 3, 6);
    return header;
}
