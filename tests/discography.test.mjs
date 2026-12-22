/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { groupRecords, isEp, matchesRecord, newestFirst, oldestFirst, recordYear } = (
    await runnerImport('./src/renderer/features/artists/utils/discography.ts')
).module;

const album = (name, { date = null, original = null, types = [] } = {}) => ({
    name,
    originalDate: original,
    originalYear: null,
    releaseDate: date,
    releaseTypes: types,
    releaseYear: null,
});
const names = (albums) => albums.map(({ name }) => name);

test('records are grouped by release type, untagged ones as albums', () => {
    const groups = groupRecords([
        album('Untagged'),
        album('EP', { types: ['EP'] }),
        album('Live EP', { types: ['ep', 'live'] }),
        album('Best of', { types: ['Album', 'Compilation'] }),
        album('Soundtrack', { types: ['album', 'soundtrack'] }),
        album('Remixes', { types: ['album', 'remix'] }),
    ]);
    assert.deepEqual(
        groups.map(({ group, records }) => [group, names(records)]),
        [
            ['albums', ['Untagged', 'EP', 'Soundtrack']],
            ['live', ['Live EP']],
            ['compilations', ['Best of']],
            ['demos', ['Remixes']],
        ],
    );
    assert.equal(isEp(album('EP', { types: ['EP'] })), true);
});

test('records are ordered by first release, and dated by it', () => {
    const remaster = album('Remaster', { date: '2011-09-26', original: '1973-03-01' });
    const records = [
        remaster,
        album('Undated'),
        album('Late 2017', { date: '2017-12-31' }),
        album('Early 2017', { date: '2017-02-24' }),
        album('Year only', { date: '1980' }),
    ];
    assert.deepEqual(names(newestFirst(records)), [
        'Late 2017',
        'Early 2017',
        'Year only',
        'Remaster',
        'Undated',
    ]);
    assert.deepEqual(names(oldestFirst(newestFirst(records))), [
        'Remaster',
        'Year only',
        'Early 2017',
        'Late 2017',
        'Undated',
    ]);
    assert.equal(recordYear(remaster), '1973');
    assert.equal(recordYear(album('Undated')), '');
});

test('records are found without accents, case or curly quotes', () => {
    assert.ok(matchesRecord(album('Paper Mâché Dream Balloon'), 'mache dream '));
    assert.ok(matchesRecord(album('Infest the Rats’ Nest'), "rats' nest"));
    assert.ok(matchesRecord(album('無罪モラトリアム'), 'モラ'));
    assert.ok(!matchesRecord(album('Nonagon Infinity'), 'rats'));
});
