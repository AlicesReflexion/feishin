/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const load = async (name) =>
    (
        await runnerImport(`./src/renderer/features/classical/utils/${name}.ts`, {
            resolve: { alias: { '/@': resolve('src') } },
        })
    ).module;
const { getPieceTitle } = await load('piece-titles');
const { getForces, getOpus, getYears } = await load('piece-facts');
const { getProgramme, groupCast } = await load('programme');

const piece = (values) => ({
    catalogue: null,
    composerId: 'co-1',
    firstYear: null,
    id: 'wo-1',
    key: null,
    lastYear: null,
    name: 'Sonata',
    nameEnglish: null,
    nickname: null,
    number: null,
    opus: null,
    parentId: null,
    position: null,
    premiered: null,
    published: null,
    scoring: [],
    set: null,
    ...values,
});
const title = (name, values) => getPieceTitle(piece({ name, ...values }));

test('only what a piece is called is big', () => {
    for (const [name, expected] of [
        ['Piano Concerto no. 3 in C major, op. 26', 'Piano Concerto No. 3'],
        ['Requiem in D minor, K. 626', 'Requiem'],
        ['Sinfonie Nr. 5 c-Moll, op. 67', 'Sinfonie Nr. 5'],
        ['Nocturnes, op. 9: No. 2 in E-flat major', 'Nocturnes No. 2'],
        ['Gaspard de la nuit, M. 55', 'Gaspard de la nuit'],
        ['Op. 1', 'Op. 1'],
    ]) {
        assert.equal(title(name).title, expected);
    }
    assert.equal(title('Sinfonie', { nameEnglish: 'Symphony no. 1' }).title, 'Symphony No. 1');
    assert.equal(
        title('Mazurkas, op. 59: No. 1', { number: 36, set: 'Mazurka' }).title,
        'Mazurka No. 36',
    );
    assert.deepEqual(title('Symphony no. 9 in E minor, op. 95 “From the New World”'), {
        from: null,
        quoted: 'From the New World',
        title: 'Symphony No. 9',
    });
    assert.equal(title('Piano Sonata no. 14', { nickname: 'Moonlight' }).quoted, 'Moonlight');
});

test('opus, years and forces are as they are printed', () => {
    assert.equal(getOpus(piece({ opus: 'op. 9 no. 2' })), 'Op. 9 No. 2');
    assert.equal(getOpus(piece({ catalogue: 'BWV 988' })), 'BWV 988');
    assert.equal(getOpus(piece()), null);
    assert.equal(getYears(piece({ firstYear: 1917, lastYear: 1921 })), '1917-1921');
    assert.equal(getYears(piece({ firstYear: 1921, lastYear: 1921 })), '1921');
    assert.equal(getYears(piece({ published: 1801 })), '1801');
    assert.equal(getYears(piece()), null);
    assert.deepEqual(getForces(piece({ name: 'Masques', scoring: ['piano'] })), ['piano']);
    assert.deepEqual(getForces(piece({ name: 'Piano Sonata', scoring: ['piano'] })), []);
});

const composer = { artist: { id: 'ar-1' }, id: 'co-1', name: 'Ravel' };
const songs = (...ids) => ids.map((id) => ({ discNumber: 1, id, name: `Song ${id}` }));
const pianist = { artistId: 'ar-2', name: 'Argerich', plays: ['piano'], role: 'instrument' };
const performance = (id, parts, performers = [pianist]) => ({
    id,
    parts,
    performers,
    recordedAt: null,
    recordedFrom: null,
    recordedTo: null,
});
const movement = (pieceId, movementId, values) => ({
    movementId,
    numeral: null,
    performed: null,
    pieceId,
    title: null,
    version: null,
    within: [],
    ...values,
});

test('movements are under their piece, and single pieces in a line', () => {
    const programme = getProgramme(
        {
            composers: [composer],
            pieces: [
                piece({ id: 'wo-1', name: 'Gaspard de la nuit' }),
                piece({ id: 'wo-2', name: 'Pavane' }),
            ],
            sections: [
                {
                    pieceId: 'wo-1',
                    songs: [
                        performance('a', [
                            movement('wo-1', 'mo-1', { numeral: 'I', title: 'Ondine' }),
                        ]),
                        performance('b', [
                            movement('wo-1', 'mo-2', { title: 'II. Le gibet', within: ['Part 2'] }),
                        ]),
                    ],
                },
                { pieceId: 'wo-2', songs: [performance('c', [movement('wo-2', null)])] },
                { pieceId: null, songs: [performance('d', [], [])] },
            ],
        },
        songs('a', 'b', 'c', 'd'),
    );
    assert.deepEqual(
        programme.blocks.map(({ composer, rows, type }) => [
            type,
            composer?.name ?? null,
            rows.map(({ heading, numeral, title }) => [heading, numeral, title]),
        ]),
        [
            [
                'movements',
                'Ravel',
                [
                    [null, 'I', 'Ondine'],
                    ['Part 2', 'II', 'Le gibet'],
                ],
            ],
            ['piece', null, [[null, null, 'Pavane']]],
            ['songs', null, [[null, null, 'Song d']]],
        ],
    );
    assert.equal(programme.pieceCount, 2);
    assert.deepEqual(
        programme.cast.map(({ name }) => name),
        ['Argerich'],
    );
    assert.ok(programme.blocks.every(({ cast }) => !cast.length));
    assert.equal(programme.isOwnMusic, false);
});

test('what follows each other in a collection is under its name', () => {
    const programme = getProgramme(
        {
            composers: [composer],
            pieces: [
                piece({ id: 'wo-9', isCollection: true, name: 'Études, op. 10' }),
                piece({ id: 'wo-1', name: 'Étude no. 1', parentId: 'wo-9', position: 1 }),
                piece({ id: 'wo-3', name: 'Étude no. 3', parentId: 'wo-9', position: 3 }),
            ],
            sections: ['wo-1', 'wo-3'].map((id, i) => ({
                pieceId: id,
                songs: [performance('ab'[i], [movement(id, null)])],
            })),
        },
        songs('a', 'b'),
    );
    assert.equal(programme.blocks.length, 1);
    const [{ piece: shown, rows, type }] = programme.blocks;
    assert.deepEqual([type, shown.id], ['collection', 'wo-9']);
    assert.deepEqual(
        rows.map(({ numeral }) => numeral),
        ['1', '3'],
    );
});

test('an album with one classical piece among others stays a list', () => {
    const sections = [
        { pieceId: 'wo-1', songs: [performance('a', [movement('wo-1', null)])] },
        { pieceId: null, songs: ['b', 'c'].map((id) => performance(id, [], [])) },
    ];
    const programme = { composers: [composer], pieces: [piece()], sections };
    assert.equal(getProgramme(programme, songs('a', 'b', 'c')), null);
});

test('who plays in most of it is at the front, and the others where they play', () => {
    const singer = { artistId: null, name: 'Norman', plays: ['soprano'], role: 'voice' };
    const quartet = { artistId: 'ar-5', name: 'Quartet', plays: [], role: 'ensemble' };
    const violins = [
        { artistId: 'ar-6', name: 'One', plays: ['violin I'], role: 'instrument' },
        { artistId: 'ar-7', name: 'Two', plays: ['2nd violin', 'Violin'], role: 'instrument' },
    ];
    const ids = ['a', 'b', 'c'];
    const programme = getProgramme(
        {
            composers: [{ ...composer, artist: { id: 'ar-6' } }],
            pieces: ids.map((id) => piece({ id, name: `Piece ${id}` })),
            sections: ids.map((id) => ({
                pieceId: id,
                songs: [
                    {
                        ...performance(
                            id,
                            [movement(id, null)],
                            [...violins, quartet, ...(id === 'c' ? [singer] : [])],
                        ),
                        recordedFrom: id === 'a' ? '1967-05' : null,
                        recordedTo: id === 'b' ? '1974' : '1967',
                    },
                ],
            })),
        },
        songs(...ids),
    );
    assert.deepEqual(
        groupCast(programme.cast).map(({ labels, members }) => [
            labels,
            members.map(({ name }) => name),
        ]),
        [
            [['ensemble'], ['Quartet']],
            [['violin'], ['One', 'Two']],
        ],
    );
    assert.deepEqual(
        programme.blocks.map(({ cast }) => cast.map(({ name }) => name)),
        [[], [], ['Norman']],
    );
    assert.deepEqual(programme.recorded, [1967, 1974]);
    assert.equal(programme.isOwnMusic, true);
});

test('a new disc is announced where it starts, also within a piece', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const sections = [
        {
            pieceId: 'wo-1',
            songs: ['a', 'b', 'c'].map((id) =>
                performance(id, [movement('wo-1', `mo-${id}`, { title: id })]),
            ),
        },
        { pieceId: 'wo-2', songs: [performance('d', [movement('wo-2', null)])] },
    ];
    const pieces = [piece(), piece({ id: 'wo-2', name: 'Pavane' })];
    const getDiscs = (...discs) =>
        getProgramme(
            { composers: [composer], pieces, sections },
            songs(...ids).map((song, i) => ({ ...song, discNumber: discs[i] })),
        ).blocks.map(({ rows }) => rows.map(({ isNewDisc }) => isNewDisc));
    assert.deepEqual(getDiscs(1, 1, 2, 2), [[true, false, true], [false]]);
    assert.deepEqual(getDiscs(1, 1, 1, 1), [[false, false, false], [false]]);
});

test('a player who is only known for one of the songs is not at the front', () => {
    const ids = ['a', 'b', 'c'];
    const { blocks, cast } = getProgramme(
        {
            composers: [composer],
            pieces: ids.map((id) => piece({ id, name: `Piece ${id}` })),
            sections: ids.map((id) => ({
                pieceId: id,
                songs: [performance(id, [movement(id, null)], id === 'b' ? [pianist] : [])],
            })),
        },
        songs(...ids),
    );
    assert.deepEqual(cast, []);
    assert.deepEqual(
        blocks.map((block) => block.cast.length),
        [0, 1, 0],
    );
});
