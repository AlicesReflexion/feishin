/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';

const { getPeriod, sortPieces } = (
    await runnerImport('./src/renderer/features/classical/utils/piece-kinds.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

const instrument = (...plays) => ({ plays, role: 'instrument' });
const roles = (...names) => names.map((role) => ({ plays: [], role }));
const sort = (born, ...pieces) =>
    sortPieces({
        composers: [{ born, died: null, firstYear: null, id: 'co-1' }],
        pieces: pieces.map((piece, i) => ({
            composerId: 'co-1',
            firstYear: null,
            form: null,
            id: String(i),
            nameEnglish: null,
            performers: [],
            scoring: [],
            set: null,
            type: null,
            ...piece,
        })),
    }).map(({ form, players }) => [form, players]);

test('composers are in the period they were 39 in', () => {
    const period = (born, other) => getPeriod({ born, died: null, firstYear: null, ...other });
    assert.equal(period('1685-03-21'), 'baroque');
    assert.equal(period('1770-12'), 'classical');
    assert.equal(period('1810'), 'romantic');
    assert.equal(period('1862'), 'turn');
    assert.equal(period('1906'), 'modern');
    assert.equal(period('1933'), 'recent');
    // Without a birth, by their music or their death
    assert.equal(period(null, { firstYear: 1720 }), 'baroque');
    assert.equal(getPeriod({ born: null, died: null, firstYear: null }, [1890, 1880]), 'romantic');
    assert.equal(period(null, { died: '1791' }), 'classical');
});

test('the form is from the data, and otherwise from the name', () => {
    const piano = { performers: [instrument('piano')] };
    const forms = sort(
        '1810',
        { form: 'nocturne', name: 'Nocturne no. 2', ...piano },
        { name: 'Mazurka in A minor', ...piano },
        { form: 'suite', name: 'Slavonic Dances, op. 46', ...piano },
        { form: 'prelude', name: 'Les Préludes', type: 'Symphonic poem' },
        { name: 'Musikalisches Opfer', ...piano },
        { name: 'La Campanella', ...piano },
        { name: 'Ave verum corpus', performers: roles('choir') },
        { name: 'Silent Night', performers: roles('choir', 'conductor') },
    ).map(([form]) => form);
    assert.deepEqual(forms, [
        'nocturnes',
        'mazurkas',
        'dances',
        'symphonicPoems',
        'canons',
        'characterPieces',
        'sacred',
        'songs',
    ]);
    // Where anything can be called a song
    const recent = sort(
        '1936',
        { form: 'song', name: 'First Light', ...piano },
        { form: 'song', name: 'The Lamb', performers: roles('choir') },
        {
            form: 'song cycle',
            name: 'Seven Sonnets',
            performers: [instrument('piano'), ...roles('voice')],
        },
    );
    assert.deepEqual(recent, [
        ['newMusic', 'piano'],
        ['songs', 'choir'],
        ['songs', 'voice'],
    ]);
});

test('the players are from the scoring, and otherwise from what it is or who plays it', () => {
    const players = (born, piece) => sort(born, { name: '', ...piece })[0][1];
    assert.equal(players('1810', { scoring: ['piano'] }), 'piano');
    assert.equal(players('1810', { scoring: ['voice', 'piano'] }), 'voice');
    assert.equal(players('1810', { scoring: ['soprano', 'orchestra'] }), 'voicesAndOrchestra');
    assert.equal(players('1810', { form: 'quartet', scoring: ['strings'] }), 'chamber');
    assert.equal(players('1810', { form: 'symphony', scoring: ['strings'] }), 'orchestra');
    assert.equal(players('1810', { scoring: ['violin', 'piano'] }), 'chamber');
    // What is written for a keyboard is for one of its time
    assert.equal(players('1685', { scoring: ['keyboard'] }), 'keyboard');
    assert.equal(players('1756', { scoring: ['keyboard'] }), 'piano');
    // Only the soloist is known, or there is nobody else
    const concerto = { form: 'concerto', scoring: ['piano'] };
    assert.equal(players('1810', concerto), 'orchestra');
    assert.equal(players('1810', { ...concerto, performers: [instrument('piano')] }), 'piano');
    assert.equal(
        players('1860', { name: 'Symphony no. 2', performers: roles('orchestra', 'choir') }),
        'voicesAndOrchestra',
    );
    const italian = { ...concerto, performers: [instrument('harpsichord')], scoring: [] };
    assert.equal(players('1685', italian), 'keyboard');
    const unnamed = { ...concerto, performers: roles('performer'), scoring: ['harpsichord'] };
    assert.equal(players('1685', unnamed), 'keyboard');
    // The data has the orchestra, and the recording the singer, or the other way around
    const song = { form: 'song', name: 'Lied' };
    const sung = { ...song, performers: roles('voice'), scoring: ['orchestra'] };
    assert.equal(players('1864', sung), 'voicesAndOrchestra');
    const scored = { ...song, performers: roles('orchestra'), scoring: ['soprano'] };
    assert.equal(players('1864', scored), 'voicesAndOrchestra');
    const anthem = { performers: roles('choir', 'orchestra'), scoring: ['organ', 'orchestra'] };
    assert.equal(players('1685', { form: 'anthem', ...anthem }), 'voicesAndOrchestra');
    const overture = { form: 'opera overture', performers: roles('orchestra') };
    assert.equal(players('1756', overture), 'orchestra');
    // A recording of something else than the original
    const arranged = { form: 'prelude', performers: roles('orchestra', 'voice') };
    assert.equal(players('1810', { ...arranged, scoring: ['piano'] }), 'piano');
    assert.equal(players('1810', { name: 'Violin Sonata no. 1' }), 'chamber');
});

test('what nobody knows the players of is like the others of its composer, or tape', () => {
    const piano = { name: 'Etude', performers: [instrument('piano')] };
    assert.deepEqual(sort('1937', piano, piano, { name: 'Mad Rush' }).at(-1), [
        'newMusic',
        'piano',
    ]);
    assert.deepEqual(sort('1922', { name: 'Bohor' }, { name: 'Concret PH' }), [
        ['tape', 'tape'],
        ['tape', 'tape'],
    ]);
    assert.deepEqual(sort('1810', { name: 'Unknown' }), [['characterPieces', 'chamber']]);
});
