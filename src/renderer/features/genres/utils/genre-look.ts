import { GENRE_ICONS } from './genre-icons';

const TONES: Record<string, string | undefined> = {
    Ambient: '#405468',
    Blues: '#3d4a70',
    'Classical Music': '#5c5142',
    Country: '#85592c',
    Dance: '#894d36',
    'Easy Listening': '#6e5a4b',
    Electronic: '#305551',
    Experimental: '#4a4d66',
    Folk: '#64512b',
    'Hip Hop': '#775640',
    'Industrial / Noise': '#4b4a47',
    Jazz: '#9b6231',
    Metal: '#453f3d',
    'Musical Theatre and Entertainment': '#7c3040',
    'New Age': '#3e6462',
    Pop: '#7a4350',
    Psychedelia: '#75466f',
    'Punk / Post-Punk / Hardcore': '#6d3630',
    'R&B / Soul / Funk': '#524158',
    'Reggae / Ska / Dancehall': '#4e5a35',
    'Regional Music': '#4a6148',
    Rock: '#853b30',
    'Scenes & Movements': '#5a3d4c',
    'Singer-Songwriter': '#6f4f3c',
    'Spoken Word': '#56504a',
};
// For the small ones, and what is not in the tree
const OTHER_TONES = ['#53473c', '#46505c', '#64453f', '#4f5440', '#5b4657', '#6a5433'];

// Same name, same look, whatever the sort order
export const hashName = (name: string) => {
    let hash = 0;
    for (const char of name) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
    return hash;
};

// Every step down from the main genre is a little darker
export const getTone = ([genre]: string[], level = 0) => {
    const tone = TONES[genre] ?? OTHER_TONES[hashName(genre) % OTHER_TONES.length];
    return level ? `color-mix(in srgb, ${tone}, #1b130f ${Math.min(5, level) * 15}%)` : tone;
};

// A genre without a drawing borrows that of the next one above it
export const findIcon = (path: string[]) =>
    GENRE_ICONS[path.findLast((genre) => Object.hasOwn(GENRE_ICONS, genre)) ?? 'Uncategorised']!;
