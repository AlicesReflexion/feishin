import assert from 'node:assert/strict';
import test from 'node:test';

import {
    getSongFolderPath,
    isAbsoluteSongPath,
} from '../src/renderer/features/folders/utils/song-folder-path.ts';

test('a relative Subsonic path uses directory IDs and stops before the hidden library root', async () => {
    const artist = 'Erik Satie; 小川典子';
    const album = 'Noriko Ogawa Plays Erik Satie [24-96kHz FLAC]';
    const path = artist + '/' + album + '/06 - Le Réveil de la mariée.flac';
    assert.equal(isAbsoluteSongPath(path), false);
    const folders = await getSongFolderPath(path, 'al-42', async (id) => {
        assert.equal(id, 'al-42');
        return { parentId: 'al-9' };
    });
    assert.deepEqual(folders, [
        { id: 'al-9', name: artist },
        { id: 'al-42', name: album },
    ]);
});

test('local and mapped paths stay in the OS file manager', () => {
    for (const path of [
        'M:\\Music\\track.flac',
        '\\\\nas\\Music\\track.flac',
        '/music/track.flac',
    ]) {
        assert.equal(isAbsoluteSongPath(path), true);
    }
});
