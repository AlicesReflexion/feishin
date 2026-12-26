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
const MAX_SAMPLE_RATE = 96000;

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

// At a constant bitrate every 20 ms packet has the same size, and Ogg adds the same to every
// page of 50. So the size is known before the first byte is: speakers can only seek in a file
// whose size they are told up front, and this way they don't have to wait for the whole track.
const RATE = 48000;
const PACKET_SAMPLES = 960;
const PACKET_BYTES = 800 + 4; // 320 kbps, and its four lacing values
const PAGE_PACKETS = 50;
const PAGE_HEADER = 27;
const FILE_HEADER = 121;
const PRE_SKIP = 312;

export type OpusFile = ReturnType<typeof transcodeToOpus>;

export function opusSize(samples: number) {
    const packets = Math.ceil((samples + PRE_SKIP) / PACKET_SAMPLES);
    return FILE_HEADER + Math.ceil(packets / PAGE_PACKETS) * PAGE_HEADER + packets * PACKET_BYTES;
}

// Writes the track to a file, from which it can be read while FFmpeg is still at it.
export function transcodeToOpus(url: string, seconds: number, path: string) {
    const samples = Math.max(1, Math.round(seconds * RATE));
    const size = opusSize(samples);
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
            ...['-v', 'error', '-nostdin', '-i', url, '-map', '0:a:0', '-map_metadata', '-1'],
            // Exactly the announced length, even if the file turns out a little longer or shorter.
            ...['-af', `aresample=${RATE},apad,atrim=end_sample=${samples}`, '-ac', '2'],
            ...['-c:a', 'libopus', '-b:a', '320k', '-vbr', 'off', '-frame_duration', '20'],
            ...['-page_duration', '1000000', '-fflags', '+bitexact', '-flags:a', '+bitexact'],
            ...['-f', 'ogg', 'pipe:1'],
        ],
        { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
    );
    let stderr = '';
    ffmpeg.stderr.on('data', (data) => (stderr = (stderr + data).slice(-2000)));
    ffmpeg.once('error', (error) => (failure ??= error));

    const done = (async () => {
        try {
            const file = await opened;
            for await (const chunk of ffmpeg.stdout) {
                await file.write(chunk);
                written += chunk.length;
                wake();
            }
            if (written !== size) {
                failure ??= new Error(`FFmpeg wrote ${written} of ${size} bytes. ${stderr}`);
            }
        } catch (error) {
            failure ??= error as Error;
        }
        wake();
        if (failure) throw failure;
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
