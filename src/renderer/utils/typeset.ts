// Server text uses straight quotes and, from some taggers, decomposed accents. Set both for print.
export const typeset = (text: string) =>
    text
        .normalize('NFC')
        // Pairs only, so a 7" or 12" mix keeps its inch mark, also inside a quoted title
        .replace(/(^|[^\d"])"([^"\n]+(?:(?<=\d)"[^"\n]*[\p{L}\p{N}.!?)])*)"/gu, '$1“$2”')
        // Elisions ('90s, rock 'n' roll) take an apostrophe even where a quote could open
        .replace(/'(?=\d\ds?\b|(?:n|til|cause|em|bout|round|tis|twas)\b)/gi, '’')
        .replace(/(^|[\s([{“/–-])'(?=\S)/g, '$1‘')
        .replace(/'/g, '’');

// Capitals run large and tight beside mixed-case titles
export const isAllCaps = (text: string) =>
    text === text.toUpperCase() && text !== text.toLowerCase();
