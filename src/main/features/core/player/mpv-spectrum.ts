// Probe this graph before attaching it to playback. MPV builds vary in FFmpeg support.
// Only the discarded copy may negotiate a different sample rate, format or layout.
export const spectrumHz = 72;
// Only the analysis copy runs at 46,080 Hz, giving exactly 640 samples per window.
const sampleRate = 46080;
export const spectrumTag = 'feishin_spectrum';
export const spectrumBands = [
    50, 83, 138, 230, 383, 637, 1060, 1760, 2930, 4880, 8120, 13500,
] as const;
// Pack the analysis bands in FFmpeg's 7.1.4 channel order for one timestamp per window.
const channels = ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'SL', 'SR', 'TFL', 'TFR', 'TBL', 'TBR'];

const graph = [
    'asplit[out][viz]',
    `[viz]aresample=${sampleRate}:ochl=mono:osf=fltp,asplit=${spectrumBands.length}` +
        spectrumBands.map((_, i) => `[a${i}]`).join(''),
    // The band centers are about 0.73 octaves apart.
    ...spectrumBands.map((hz, i) => `[a${i}]bandpass=f=${hz}:t=o:w=0.7[b${i}]`),
    spectrumBands.map((_, i) => `[b${i}]`).join('') +
        `join=inputs=${spectrumBands.length}:channel_layout=${channels.join('+')}:map=` +
        channels.map((channel, i) => `${i}.0-${channel}`).join('|') +
        `,asetnsamples=n=${sampleRate / spectrumHz}:p=0` +
        ',astats=metadata=1:measure_perchannel=RMS_level:measure_overall=none:reset=1' +
        `,ametadata@${spectrumTag}=mode=print,anullsink`,
].join(';');

export const spectrumFilter = `@${spectrumTag}:lavfi=[${graph}]`;

export type SpectrumFrame = { db: number[]; time: number };

// ametadata emits one header and one log message per channel. Lost lines must
// discard a window, never combine measurements from different windows.
export function createSpectrumParser() {
    let frame: SpectrumFrame | undefined;

    return (line: string): SpectrumFrame | undefined => {
        if (!line.startsWith(`ametadata@${spectrumTag}: `)) return;

        if (line.startsWith(`ametadata@${spectrumTag}: frame:`)) {
            const pts = /\bpts:(-?\d+)\s/.exec(line);
            frame = pts ? { db: [], time: Number(pts[1]) / sampleRate } : undefined;
            return;
        }

        if (!frame) return;
        const match = /: lavfi\.astats\.(\d+)\.RMS_level=(-inf|-?\d+(?:\.\d+)?)\s*$/.exec(line);
        if (!match || Number(match[1]) !== frame.db.length + 1) {
            frame = undefined;
            return;
        }

        frame.db.push(match[2] === '-inf' ? -120 : Math.max(-120, Number(match[2])));
        if (frame.db.length === spectrumBands.length) {
            const complete = frame;
            frame = undefined;
            return complete;
        }
        return undefined;
    };
}
