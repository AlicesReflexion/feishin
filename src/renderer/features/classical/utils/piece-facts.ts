import type { Piece } from '/@/shared/types/classical-types';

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
