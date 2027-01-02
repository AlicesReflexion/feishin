import type {
    Composer,
    OwnedPiece,
    OwnedPieces,
    PerformerRole,
    Piece,
} from '/@/shared/types/classical-types';

import groupBy from 'lodash/groupBy';
import maxBy from 'lodash/maxBy';

import { getKeyId, KeyId } from '/@/renderer/features/classical/utils/keys';

// What a piece is, for finding it. The data only says it for some, and rarely in the same words, so the
// rest is told from the names, and at last from who plays it.

// From the smallest to the largest, and what nobody plays
export const PLAYERS = [
    'piano',
    'voice',
    'keyboard',
    'chamber',
    'choir',
    'orchestra',
    'voicesAndOrchestra',
    'tape',
] as const;
export type Players = (typeof PLAYERS)[number];

// The years are of the music. Who was 39 in them belongs there, which is where nearly everybody is put.
export const PERIODS = [
    { from: 1600, id: 'baroque', to: 1750 },
    { from: 1750, id: 'classical', to: 1815 },
    { from: 1815, id: 'romantic', to: 1890 },
    { from: 1890, id: 'turn', to: 1920 },
    { from: 1920, id: 'modern', to: 1950 },
    { from: 1950, id: 'recent', to: null },
] as const;
export type Period = (typeof PERIODS)[number]['id'];
const PRIME = 39;

export const getBirthYear = ({ born }: Pick<Composer, 'born'>) => parseInt(born ?? '') || null;
export const getDeathYear = ({ died }: Pick<Composer, 'died'>) => parseInt(died ?? '') || null;

// By when they lived, or else by when they wrote what the library has
export const getPeriod = (
    composer: Pick<Composer, 'born' | 'died' | 'firstYear'>,
    years: number[] = [],
): Period => {
    const [birth, death] = [getBirthYear(composer), getDeathYear(composer)];
    const prime =
        (birth && birth + PRIME) ??
        composer.firstYear ??
        (years.length ? Math.min(...years) : death && death - PRIME / 2);
    // Without any date, they are most likely somebody of today
    if (!prime) return 'recent';
    return PERIODS.find(({ to }) => !to || prime < to)!.id;
};

// The first that fits of what the data says it is, or else of its name
const FORMS = [
    ['symphonicPoems', /(?:symphonic|tone) poem/],
    ['gnossiennes', /gnossienne/],
    ['nocturnes', /nocturne/],
    ['mazurkas', /mazurka/],
    ['waltzes', /waltz|valse|walzer/],
    ['intermezzi', /intermezz/],
    ['variations', /variation|veränderung|passacaglia|chaconne/],
    ['overtures', /overture/],
    ['symphonies', /symphon(?:y|ie)\b|sinfoni/],
    ['concertos', /\bconcert(?:o|i)\b|konzert/],
    ['sonatas', /sonat/],
    ['quartets', /quartet|quintet|sextet|septet|octet|\btrios?\b/],
    ['suites', /suite|partita|divertimento|serenade|cassation/],
    ['preludes', /pr[eé]lud|präludi/],
    [
        'canons',
        /\bcanons?\b|kanon|\bfug(?:ue|a)|\bfuge|ricercar|musical offering|musikalisches opfer/,
    ],
    ['etudes', /[eé]tude|\bstud(?:y|ies)\b/],
    ['inventions', /\binventio/],
    ['stage', /\bopera\b|operetta|ballet|incidental music|singspiel|soundtrack/],
    [
        'sacred',
        /\b(?:mass|missa|requiem|motet|magnificat|chorale|cantata|kantate|oratorio|anthem|psalm|te deum|stabat mater|ave (?:verum|maria)|vespers|lacrimosa|agnus dei|amen)\b/,
    ],
    [
        'dances',
        /polonaise|minuet|menuet|ländler|écossaise|gigue|pavane|sarabande|bourrée|gavotte|tarantella|bol[eé]ro|\btango\b|\bdan(?:ces?|ses?)\b|\btänze|\bmarch(?:e|es)?\b|\bgalop\b/,
    ],
    [
        'fantasies',
        /capri(?:ce|ccio)|rhapsod|fanta[si]|impromptu|scherz|ballade|barcarolle|\brondo|toccata|humoresque/,
    ],
    ['songs', /\bsongs?\b|\blied(?:er)?\b|\bcarols?\b|m[eé]lodie|\baria\b|madrigal/],
] as const satisfies [string, RegExp][];
export type Form = 'characterPieces' | 'newMusic' | 'tape' | (typeof FORMS)[number][0];

// What the data says about these is something else, like that Slavonic Dances are a suite
const NAMES: [RegExp, Form][] = [
    [/^aria variata/, 'variations'],
    [/(?:slavonic|hungarian) dance/, 'dances'],
    // Of Bach, who calls an invention for three voices a sinfonia
    [/^sinfonia .*\bbwv (?:78[7-9]|79\d|80[01])\b/, 'inventions'],
];

const getText = ({ name, nameEnglish }: Piece) => `${name} ${nameEnglish ?? ''}`.toLowerCase();

const CHOIR = /choir|chorus/;
const ELECTRONIC = /electronics|\btape\b|^upic$/;
const KEYS = /harpsichord|organ|clavichord|keyboard|celesta|moog|synthesizer/;
const ORCHESTRA = /orchestra|^winds$|band$/;
const PIANO = /piano|steinway/;
const VOICE = /voice|soprano|\balto$|tenor$|baritone|^bass$|singer|narrator|speaker/;

const isVocal = (force: string) => CHOIR.test(force) || VOICE.test(force);

type Played = Partial<Pick<OwnedPiece, 'performers'>> & Piece;

const isPlayed = ({ performers = [] }: Played, ...roles: PerformerRole[]) =>
    performers.some(({ role }) => roles.includes(role));

export const getForm = (piece: Played, period: Period): Form => {
    const { form, set, type } = piece;
    const name = getText(piece);
    const special = NAMES.find(([words]) => words.test(name));
    if (special) return special[1];
    const hasVoice = isPlayed(piece, 'choir', 'voice') || piece.scoring.some(isVocal);
    // To MusicBrainz, anything that somebody wrote lately is a song
    const isSong = period !== 'recent' || hasVoice || isPlayed(piece, 'ensemble');
    const find = (text: string) =>
        FORMS.find(([id, words]) => words.test(text) && (isSong || id !== 'songs'))?.[0];
    const isPoem = type === 'Symphonic poem';
    const kind = (set || form) && `${set ?? ''} ${form ?? ''}`;
    for (const text of [isPoem && type, kind, type, name]) {
        const found = text && find(text.toLowerCase());
        if (found) return found;
    }
    if (hasVoice && !isPlayed(piece, 'instrument')) return 'songs';
    return period === 'recent' ? 'newMusic' : 'characterPieces';
};

const getPlayersOf = (forces: string[]): null | Players => {
    const has = (test: RegExp) => forces.some((force) => test.test(force));
    if (!forces.length) return null;
    if (has(ELECTRONIC)) return 'tape';
    if (has(ORCHESTRA)) return forces.some(isVocal) ? 'voicesAndOrchestra' : 'orchestra';
    if (has(CHOIR)) return 'choir';
    if (has(VOICE)) return 'voice';
    if (forces.some((force) => !KEYS.test(force) && !PIANO.test(force))) return 'chamber';
    return has(PIANO) ? 'piano' : 'keyboard';
};

const LARGE: Form[] = ['concertos', 'overtures', 'stage', 'symphonicPoems', 'symphonies'];
const SUNG = /\bopera\b|oratorio|requiem|singspiel|cantata|kantate|magnificat|\bmass\b/;
const ENSEMBLE =
    /(?:string|piano|wind|for) (?:quartet|quintet|sextet|octet|trio)\b|streichquartett/;
const MELODIC = '(?:violin|viola|cello|flute|clarinet|oboe|horn|recorder)';
const DUO = new RegExp(`\\b${MELODIC}\\b.* sonat|sonat.*\\b${MELODIC}\\b`);
// An ensemble with more can have some voices too
const MAX_ACCOMPANISTS = 4;

// Who it takes to play it. Null if nothing tells.
const getPlayers = (piece: OwnedPiece, form: Form, period: Period): null | Players => {
    const scoring = piece.scoring.map((force) => force.toLowerCase());
    const text =
        `${getText(piece)} ${piece.set ?? ''} ${piece.form ?? ''} ${piece.type ?? ''}`.toLowerCase();
    const plays = piece.performers.flatMap(({ plays, role }) =>
        role === 'instrument' ? plays.map((name) => name.toLowerCase()) : [],
    );
    const has = (...roles: PerformerRole[]) => isPlayed(piece, ...roles);
    const scored = getPlayersOf(scoring);

    const isLarge = LARGE.includes(form);

    // The data can have the singers, and the recording the orchestra. Not if it is an arrangement.
    const hasOrchestra = has('orchestra') || scored === 'orchestra';
    const hasVoices = has('choir', 'voice') || scoring.some(isVocal);
    const isArranged =
        !isLarge &&
        scored !== 'orchestra' &&
        scoring.some((force) => PIANO.test(force) || KEYS.test(force));
    if (scored === 'voicesAndOrchestra' || (hasOrchestra && hasVoices && !isArranged)) {
        return 'voicesAndOrchestra';
    }
    if (ENSEMBLE.test(text) || DUO.test(text)) return 'chamber';
    if (SUNG.test(text) && form !== 'overtures') {
        return scored === 'choir' || (!scored && has('choir')) ? 'choir' : 'voicesAndOrchestra';
    }
    // The data often only has the soloist of a concerto, but a few are for one instrument
    const played = getPlayersOf(plays);
    const isAlone = ['keyboard', 'piano'].includes(scored ?? played ?? '');
    const isSolo =
        isAlone && piece.performers.length > 0 && !has('conductor', 'ensemble', 'orchestra');
    if (isLarge && !isSolo) return 'orchestra';
    // Those of an orchestra or a quartet
    if (scored === 'chamber' && has('orchestra')) return 'orchestra';
    // What is only for a keyboard is for one of its time
    if (scoring.length && scoring.every((force) => force.startsWith('keyboard'))) {
        return period === 'baroque' ? 'keyboard' : 'piano';
    }
    if (scored) return scored;

    if (has('orchestra')) return 'orchestra';
    if (has('choir')) return 'choir';
    if (has('voice') && plays.length <= MAX_ACCOMPANISTS) return 'voice';
    if (form === 'songs' && !plays.length) return has('ensemble') ? 'choir' : 'voice';
    if (piece.type === 'Song' && period !== 'recent') return 'voice';
    return played ?? (has('ensemble') ? 'chamber' : null);
};

// What was asked for, if anything
export interface PieceChoice {
    form?: Form;
    key?: KeyId;
    players?: Players;
}

export interface SortedPiece {
    composer: Composer;
    form: Form;
    period: Period;
    piece: OwnedPiece;
    players: Players;
}

export const isChosen = (entry: SortedPiece, { form, key, players }: PieceChoice) =>
    (!form || entry.form === form) &&
    (!players || entry.players === players) &&
    (!key || getKeyId(entry.piece.key) === key);

// What most of them are, like the pieces of a row
export const getMainForm = (pieces: Piece[], composer: Composer) => {
    const years = pieces.flatMap(({ firstYear }) => firstYear ?? []);
    const period = getPeriod(composer, years);
    const forms = groupBy(pieces.map((piece) => getForm(piece, period)));
    return maxBy(Object.values(forms), 'length')![0];
};

const sorted = new WeakMap<OwnedPieces, SortedPiece[]>();

// Sorts all that the library has, once for every page that needs it
export const sortPieces = (owned: OwnedPieces) => {
    const entries = sorted.get(owned) ?? sortAll(owned);
    sorted.set(owned, entries);
    return entries;
};

// What nobody has written down about a piece is most likely the same as for the others of its composer
const sortAll = ({ composers, pieces }: OwnedPieces): SortedPiece[] => {
    const byComposer = groupBy(pieces, 'composerId');
    return composers.flatMap((composer) => {
        const own = byComposer[composer.id] ?? [];
        const years = own.flatMap(({ firstYear }) => firstYear ?? []);
        const period = getPeriod(composer, years);
        const sorted = own.map((piece) => {
            const form = getForm(piece, period);
            return { composer, form, period, piece, players: getPlayers(piece, form, period) };
        });
        const known = sorted.flatMap(({ players }) => players ?? []);
        const usual = maxBy(Object.values(groupBy(known)), 'length')?.[0] ?? 'chamber';
        // Nobody plays these
        const isTape = period === 'recent' && known.length < sorted.length / 2;
        return sorted.map((entry) => {
            const players = entry.players ?? (isTape ? 'tape' : usual);
            const isNamed = entry.form !== 'newMusic' && entry.form !== 'characterPieces';
            return {
                ...entry,
                form: players === 'tape' && !isNamed ? 'tape' : entry.form,
                players,
            };
        });
    });
};
