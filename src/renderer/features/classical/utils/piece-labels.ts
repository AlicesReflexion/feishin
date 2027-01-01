import type { Piece } from '/@/shared/types/classical-types';

import { getOpus } from '/@/renderer/features/classical/utils/piece-facts';
import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';

export interface PieceLabel {
    isNumber: boolean;
    text: string;
}

const NUMBERED = /(?:\b(?:N[or]\.|Op\.) ?|^)(\d+)$/i;
// How many of them need a number. The odd one without it keeps its name.
const MOST = 0.6;

// "1" to "24" where a number is all that the names tell, or else the names. In a collection, they are
// counted if they have no number of their own.
export const getPieceLabels = (pieces: Piece[], isCollection = false): PieceLabel[] => {
    const titles = pieces.map((piece) => getPieceTitle(piece));
    const names = titles.map(({ title }) => title);
    const own = names.map((name) => Number(NUMBERED.exec(name)?.[1]) || null);
    const numbers = pieces.map(({ number, position }, i) =>
        isCollection ? (own[i] ?? position) : number,
    );
    const most = pieces.length * MOST;
    const isPlain =
        own.filter((number) => number !== null).length >= most ||
        new Set(names).size <= names.length / 2;
    const isSeries = isPlain && new Set(numbers.filter((number) => number !== null)).size >= most;
    const labels = titles.map(({ quoted, title }, i) => {
        const isNumber = isSeries && numbers[i] !== null && numbers.indexOf(numbers[i]) === i;
        if (isNumber) return { isNumber, text: String(numbers[i]) };
        // Of a hundred pieces called "Concerto", only the catalogue tells which is which
        const count = names.filter((name) => name === title).length;
        const kind = pieces[i].set ?? pieces[i].form ?? '';
        const isCommon = count > 3 || (count > 1 && title.toLowerCase() === kind.toLowerCase());
        return { isNumber, text: (isCommon && (quoted ?? getOpus(pieces[i]))) || title };
    });
    // Two books can both have a "Prelude and Fugue No. 1"
    return labels.map((label, i) => {
        const opus = getOpus(pieces[i]);
        const isTwice = labels.some(({ text }, j) => j !== i && text === label.text);
        return isTwice && opus && label.text !== opus
            ? { ...label, text: `${label.text}, ${opus}` }
            : label;
    });
};
