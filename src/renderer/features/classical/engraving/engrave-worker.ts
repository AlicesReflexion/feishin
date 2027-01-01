import type { PieceOpening } from '/@/shared/types/classical-types';

import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';

// Verovio comes with 8 MB of code, and takes a few milliseconds for each drawing

export interface Engraving {
    height: number;
    svg: string;
    width: number;
}
export type EngravingAnswer = { engraving: Engraving | null; id: number };
export type EngravingRequest = { id: number; opening: Pick<PieceOpening, 'format' | 'notation'> };

const MARGIN = 5;

const toolkit = createVerovioModule().then((module) => {
    // It has something to say about most of them, and draws them anyway
    module.cwrap('enableLog', null, ['number'])(0);
    return new VerovioToolkit(module);
});

const engrave = async ({ format, notation }: EngravingRequest['opening']) => {
    const verovio = await toolkit;
    verovio.setOptions({
        adjustPageHeight: true,
        adjustPageWidth: true,
        breaks: 'none',
        footer: 'none',
        header: 'none',
        inputFrom: format,
        mnumInterval: 0,
        pageMarginBottom: MARGIN,
        pageMarginLeft: MARGIN,
        pageMarginRight: MARGIN,
        pageMarginTop: MARGIN,
        scale: 40,
        svgViewBox: true,
    });
    if (!verovio.loadData(notation)) return null;
    const svg = verovio.renderToSVG(1);
    const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg)?.map(Number) ?? [];
    return width && height ? { height, svg, width } : null;
};

self.onmessage = async ({ data: { id, opening } }: MessageEvent<EngravingRequest>) => {
    const engraving = await engrave(opening).catch(() => null);
    self.postMessage({ engraving, id } satisfies EngravingAnswer);
};
