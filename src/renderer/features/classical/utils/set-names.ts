import type { Piece } from '/@/shared/types/classical-types';

import { getPieceTitle } from '/@/renderer/features/classical/utils/piece-titles';

const PLURALS: [RegExp, string][] = [
    [/ss$/, 'sses'],
    [/(?:s|music|pieces|[^\p{L}])$|^[^\p{Script=Latin}]/iu, '$&'],
    [/([^aeiou])y$/i, '$1ies'],
    [/(?:ch|sh|x|tz)$/i, '$&es'],
    [/$/, 's'],
];
const SMALL_WORD = /^(?:and|for|in|of|the|to|with)$/;

// "Piano Sonatas", "Preludes and Fugues", "Trios for Baryton". The data only knows one of each.
export const toPlural = (kind: string): string => {
    const [, one, rest = ''] = /^(.+?)( (?:for|in|of|to) .+)?$/.exec(kind.replaceAll('-', ' '))!;
    const words = one.split(' and ').map((word) => {
        const [pattern, ending] = PLURALS.find(([test]) => test.test(word))!;
        return word.replace(pattern, ending);
    });
    return `${words.join(' and ')}${rest}`
        .split(' ')
        .map((word) =>
            SMALL_WORD.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1),
        )
        .join(' ');
};

// What a series is called. "Französische Suite" has a name in English, but only on its pieces.
export const getSetName = (pieces: Piece[]) => {
    const named = pieces.find(({ set }) => set);
    if (!named?.set) return toPlural(pieces[0].form ?? '');
    const { nameEnglish, set } = named;
    const isForeign = nameEnglish && !nameEnglish.toLowerCase().includes(set.toLowerCase());
    const title = isForeign ? getPieceTitle(named).title.replace(/ No\. \d+$/, '') : '';
    return toPlural(title.toLowerCase().includes(' for ') || !title ? set : title);
};
