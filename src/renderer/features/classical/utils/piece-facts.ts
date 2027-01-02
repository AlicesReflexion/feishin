import type { Composer, Piece } from '/@/shared/types/classical-types';

import { TFunction } from 'i18next';

import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';

// "op. 9 no. 2" as it is printed. Without an opus, the number of a catalogue.
export const getOpus = ({ catalogue, opus }: Piece) =>
    opus ? opus.replace(/\bop(?:us)?\b/g, 'Op').replace(/\bno\b/g, 'No') : catalogue;

// When it was written, or else when it was first heard or printed
export const getYears = ({ firstYear, lastYear, premiered, published }: Piece): null | string => {
    const from = firstYear ?? lastYear;
    if (from === null) return premiered || published ? String(premiered ?? published) : null;
    return lastYear && lastYear !== from ? `${from}-${lastYear}` : String(from);
};

// What it is written for, unless that is clear from its name. Long lists are for the page of the piece.
export const getForces = ({ name, nameEnglish, scoring }: Piece): string[] => {
    const text = `${name} ${nameEnglish ?? ''}`.toLowerCase();
    const isClear = text.includes(' for ') || scoring.some((force) => text.includes(force));
    return isClear || scoring.length > 2 ? [] : scoring;
};

const PERIODS: Record<string, null | string> = {
    '20th-century classical music': '20th century',
    // Of Satie, who was at no front
    'avant-garde': null,
    'classical music': null,
    'Classical period': 'Classical',
    classicism: 'Classical',
    'impressionism in music': 'Impressionism',
    Romanticism: 'Romantic',
};

// "Romantic music" of Wikidata is only "Romantic" here
export const getPeriods = ({ periods }: Composer) => {
    const names = periods.map((period) =>
        period in PERIODS ? PERIODS[period] : period.replace(/ music$/, ''),
    );
    return [...new Set(names.filter((name) => name !== null))];
};

// "Nocturnes, Op. 15"
export const getNameWithOpus = (piece: Piece) =>
    [getPieceTitle(piece).title, piece.opus && getOpus(piece)].filter(Boolean).join(', ');

const INSTRUMENTS: Record<string, string> = {
    A: 'alto',
    B: 'bass',
    cl: 'clarinet',
    cor: 'horn',
    fag: 'bassoon',
    fl: 'flute',
    ob: 'oboe',
    S: 'soprano',
    T: 'tenor',
    tr: 'trumpet',
    vl: 'violin',
    vla: 'viola',
    vlc: 'cello',
};

// RISM has "vl 1" for a violin. Null for a keyboard, as that is all there is to such a piece.
export const getVoiceName = (voice: null | string) => {
    if (!voice || /[a-z]{5}/.test(voice) || voice === 'harp') return voice;
    return INSTRUMENTS[voice.split(/[\s,]/)[0]] ?? null;
};

// "1810 to 1849", or null if neither is known
export const getLife = ({ born, died }: Pick<Composer, 'born' | 'died'>, t: TFunction) => {
    const [from, to] = [born?.slice(0, 4), died?.slice(0, 4)];
    if (from && to) return t('page.classical.life', { born: from, died: to });
    if (from) return t('page.classical.born', { year: from });
    return to ? t('page.classical.died', { year: to }) : null;
};
