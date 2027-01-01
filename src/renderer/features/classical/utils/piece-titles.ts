import type { Piece } from '/@/shared/types/classical-types';

// MusicBrainz puts all there is to know in one name: "Nocturne no. 2 in E-flat major, op. 9 no. 2:
// Andante". On a page, only what it is called is big.

export interface PieceTitle {
    // The collection or the larger work that the name begins with
    from: null | string;
    // "Moonlight" of a sonata, or the first line of a cantata
    quoted: null | string;
    title: string;
}

const KEY =
    /,?\s+(?:(?:in|en|i|v) )?(?:[A-Ha-h](?:[- ](?:flat|sharp)|is|es|s|b|#|[♭♯])?[- ](?:[Mm]ajor|[Mm]inor|[Dd]ur|[Mm]oll)|(?:ut|ré|mi|fa|sol|la|si)(?: (?:bémol|dièse))? (?:majeur|mineur))(?![\p{L}])/u;
// Catalogues are in capitals, or end with a period
const CATALOGUE = (() => {
    const number = String.raw`(?:[IVXLC]+[a-z]?[:/])?[A-Z]?\d[\w.:/]*(?:[-–]\d+)?`;
    const names = String.raw`(?:[A-Z][A-Za-z]{0,3}\.?\s)?(?!N[or]\b)(?:[A-Z]{1,4}[a-z]{0,2}|KK(?: ?Anh\.)?|Illy|Wotq|WoO)`;
    const inSet = String.raw`(?:[,/]? ?[Nn](?:o|r|°)\.? ?\d+\w*)?`;
    return new RegExp(
        String.raw`[,;]?\s+(?:[Oo]p(?:us|\.)?(?: posth\.?)?,?\s*${number}|[Oo]p\. posth\.?|${names}[.,]?\s*(?:${number}|deest|Anh\.? ?[\w/]+))${inSet}(?![\p{L}\d])`,
        'gu',
    );
})();
const TEMPO =
    /^(?:(?:molto|non|più|poco|quasi|sehr|tempo|très|un|ziemlich) )*(?:adagi(?:etto|o)|agitato|allegr(?:amente|etto|issimo|o)|andant(?:e|i|ino)|animato|assai|cantabile|energico|feroce|grave|grazioso|langsam|larg(?:hetto|o)|lebhaft|leggiero|lent(?:ement|o)?|maestoso|mäßig|modéré|moderato|prestissimo|presto|rasch|risoluto|semplice|sostenuto|schnell|tranquillo|vif|viv(?:ace|acissimo|o))(?!\p{L})/iu;
const NUMERAL = /^(?:[IVXLC]+|\d+)\.\s+/;
const ONLY_NUMBER = /^(?:N[or]\. ?)?(?:\d+|[IVXLC]+)$/;

const clean = (text: string) =>
    text
        .replace(CATALOGUE, '')
        .replace(KEY, '')
        .replace(/\(\s*\)/g, '')
        .replace(/\s+([,:;.])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .replace(/^[\s,:;.]+|[\s,:;]+$/g, '')
        .replace(/\b[Nn]o\. ?(?=\d)/g, 'No. ');

// Without the tempo at the end, unless it is all that a part of something is called: "...: II. Adagio"
const withoutTempo = (name: string) => {
    let kept = name;
    for (;;) {
        const tail = /(?:\s?:|\.)\s+([^:.]+)\.?$/.exec(kept);
        if (!tail || !TEMPO.test(tail[1]) || clean(tail[1]) !== tail[1].trim()) return kept;
        const before = kept.slice(0, tail.index);
        if (/:\s+(?:[IVXLC]+|\d+)$/.test(before)) return kept;
        kept = before;
    }
};

export const getPieceTitle = (
    piece: Pick<Piece, 'name' | 'nameEnglish' | 'nickname' | 'number' | 'set'>,
): PieceTitle => {
    const name = (piece.nameEnglish ?? piece.name).replace(/[\u2010\u2011]/g, '-');
    const kept = withoutTempo(name);
    // Not a colon within quotes or brackets
    const at = kept
        .replace(/["“„][^"“”„]+["“”]|\([^()]+\)/g, (text) => text.replaceAll(':', ' '))
        .lastIndexOf(': ');
    const last = at < 0 ? '' : clean(kept.slice(at + 2).replace(NUMERAL, ''));
    const from = last ? clean(kept.slice(0, at)) || null : null;

    // "Mazurkas, op. 59: No. 1"
    if (last && ONLY_NUMBER.test(last)) {
        const { number, set } = piece;
        const title =
            set && number !== null ? `${set} No. ${number}` : `${from ?? ''} ${last}`.trim();
        return { from: null, quoted: piece.nickname, title };
    }

    const title = last || clean(kept) || name;
    const [, before, quoted] =
        /^(.*?)[\s:(]*[“”„"«]\s*([^“”„"«»]+?)\s*[“”"»]\)?$/.exec(title) ?? [];
    if (quoted) return { from, quoted: before ? quoted : piece.nickname, title: before || quoted };
    const isNamed = !piece.nickname || name.includes(piece.nickname);
    return { from, quoted: isNamed ? null : piece.nickname, title };
};
