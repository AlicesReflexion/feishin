import { redraw } from '/@/shared/components/icon/redraw';

// Around the circle from the top, each a fifth above the one before it. The minor keys have the notes of
// the major ones next to them.
const MAJOR = 'C,G,D,A,E,B,F-sharp,D-flat,A-flat,E-flat,B-flat,F'.split(',');
const MINOR = 'A,E,B,F-sharp,C-sharp,G-sharp,E-flat,B-flat,F,C,G,D'.split(',');
// The same key by another name
const SAME: Record<string, string | undefined> = {
    'A-flat minor': 'G-sharp minor',
    'A-sharp minor': 'B-flat minor',
    'C-flat major': 'B major',
    'C-sharp major': 'D-flat major',
    'D-sharp minor': 'E-flat minor',
    'G-flat major': 'F-sharp major',
};

// Like "C-sharp minor"
export type KeyId = string;

export const CIRCLE_SIZE = 204;
const CENTER = CIRCLE_SIZE / 2;
// The radius of the inner and outer edge: what is drawn, and what the pointer can be on
const RINGS = {
    major: { band: [87, 100], target: [69, 102] },
    minor: { band: [53, 64], target: [32, 69] },
};
const TAKES = [0, 1, 2];

// A twelfth of a ring
const getPart = (i: number, [inner, outer]: number[], gap: number) => {
    const at = (radius: number, side: -1 | 1, along = 0) => {
        const angle = ((i - 3) / 6) * Math.PI + side * (Math.PI / 12 - gap / radius);
        const x = CENTER + radius * (Math.cos(angle) - along * Math.sin(angle));
        const y = CENTER + radius * (Math.sin(angle) + along * Math.cos(angle));
        return `${x.toFixed(2)} ${y.toFixed(2)}`;
    };
    // How far the handles of the curve are from its ends
    const along = (radius: number) => (4 / 3) * Math.tan((Math.PI / 6 - (2 * gap) / radius) / 4);
    const [a, b] = [along(outer), along(inner)];
    return `M${at(outer, -1)}C${at(outer, -1, a)} ${at(outer, 1, -a)} ${at(outer, 1)}L${at(inner, 1)}C${at(inner, 1, -b)} ${at(inner, -1, b)} ${at(inner, -1)}Z`;
};

const getKeys = (tonics: string[], mode: 'major' | 'minor') =>
    tonics.map((tonic, i) => {
        const { band, target } = RINGS[mode];
        const clean = getPart(i, band, 1.7);
        return {
            id: `${tonic} ${mode}` as KeyId,
            // Like "C\u266fm", as on a sheet with chords
            label:
                tonic.replace('-sharp', '\u266f').replace('-flat', '\u266d') +
                (mode === 'minor' ? 'm' : ''),
            takes: TAKES.map((take) => redraw(clean, take, 64, 0.5)),
            target: getPart(i, target, 0),
            tonic,
        };
    });

export const KEYS = [...getKeys(MAJOR, 'major'), ...getKeys(MINOR, 'minor')];
const IDS = new Set(KEYS.map(({ id }) => id));

// Null if it isn't known, or not one of these
export const getKeyId = (key: null | string): KeyId | null => {
    const id = key && (SAME[key] ?? key);
    return id && IDS.has(id) ? id : null;
};
