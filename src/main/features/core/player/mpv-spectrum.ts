// Only the discarded copy may negotiate a different sample rate, format or layout.
const bands = [50, 110, 250, 550, 1200, 2700, 6000, 13500];
const channels = ['FL', 'FR', 'FC', 'LFE', 'BL', 'BR', 'SL', 'SR'];

const graph = [
    'asplit[out][viz]',
    '[viz]aresample=48000:ochl=mono:osf=fltp,asplit=8' + bands.map((_, i) => `[a${i}]`).join(''),
    ...bands.map((hz, i) => `[a${i}]bandpass=f=${hz}:t=o:w=1.1[b${i}]`),
    bands.map((_, i) => `[b${i}]`).join('') +
        'join=inputs=8:channel_layout=7.1:map=' +
        channels.map((channel, i) => `${i}.0-${channel}`).join('|') +
        ',asetnsamples=n=2400:p=0' + // 50 ms at 48 kHz
        ',astats=metadata=1:measure_perchannel=RMS_level:measure_overall=none:reset=1' +
        ',ametadata@feishin=mode=print,anullsink',
].join(';');

export const spectrumFilter = `@flame:lavfi=[${graph}]`;

export type SpectrumFrame = { db: number[]; time: number };

// ametadata emits one header and one log message per channel. Lost lines must
// discard a window, never combine measurements from different windows.
export function createSpectrumParser() {
    let frame: SpectrumFrame | undefined;

    return (line: string): SpectrumFrame | undefined => {
        if (!line.startsWith('ametadata@feishin: ')) return;

        if (line.startsWith('ametadata@feishin: frame:')) {
            const pts = /\bpts:(-?\d+)\s/.exec(line);
            frame = pts ? { db: [], time: Number(pts[1]) / 48000 } : undefined;
            return;
        }

        if (!frame) return;
        const match = /: lavfi\.astats\.(\d+)\.RMS_level=(-inf|-?\d+(?:\.\d+)?)\s*$/.exec(line);
        if (!match || Number(match[1]) !== frame.db.length + 1) {
            frame = undefined;
            return;
        }

        frame.db.push(match[2] === '-inf' ? -120 : Number(match[2]));
        if (frame.db.length === bands.length) {
            const complete = frame;
            frame = undefined;
            return complete;
        }
    };
}
