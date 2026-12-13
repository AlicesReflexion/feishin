// Probe this graph before attaching it to playback. MPV builds vary in FFmpeg support.
// Only the discarded copy may negotiate a different sample rate, format or layout.
export const spectrumHz = 36;
// Only the analysis copy runs at 46,080 Hz, giving exactly 1,280 samples per window.
const sampleRate = 46080;
export const spectrumTag = 'feishin_spectrum';
// Give the bass octave four wider bands so kick drums decay quickly without
// blurring neighboring pitches. Space the remaining 60 logarithmically.
export const spectrumBands = [
    50,
    59.46,
    70.71,
    84.09,
    ...Array.from({ length: 60 }, (_, i) => Number((100 * 135 ** (i / 59)).toFixed(2))),
];

const graph = [
    'asplit[out][viz]',
    `[viz]aresample=${sampleRate}:ochl=mono:osf=fltp,asplit=${spectrumBands.length}` +
        spectrumBands.map((_, i) => `[a${i}]`).join(''),
    ...spectrumBands.map((hz, i) => {
        const octaves = hz < 100 ? 0.2 : 0.11;
        return `[a${i}]bandpass=f=${hz}:t=o:w=${octaves}[b${i}]`;
    }),
    // All inputs are mono, so amerge preserves the bass-to-treble input order.
    spectrumBands.map((_, i) => `[b${i}]`).join('') +
        `amerge=inputs=${spectrumBands.length}` +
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
