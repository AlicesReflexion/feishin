import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { createMemoryRouter } from 'react-router';
import { runnerImport } from 'vite';

const { getBackAction, rememberPage } = (
    await runnerImport('./src/renderer/router/page-history.ts', {
        resolve: { alias: { '/@': resolve('src') } },
    })
).module;

test('detail Back restores the original entry and follows Back, Forward and replace', async () => {
    const router = createMemoryRouter([{ path: '*' }]);
    const { navigate } = router;
    const back = (index) => getBackAction(index, '/library/albums', navigate, (key) => key);
    const record = (index, title) => rememberPage(index, { ...router.state.location, title });

    record(0);
    await navigate('/library/album-artists/1');
    record(1, 'Massive Attack');
    record(1); // The outlet can also record the same location after the detail mounts.
    assert.equal(back(1).label, 'page.sidebar.home');
    await navigate('/library/albums/2');
    record(2, 'Mezzanine');
    assert.equal(back(2).label, 'Massive Attack');
    await back(2).goBack();
    assert.equal(back(1).label, 'page.sidebar.home');
    await navigate(1);
    assert.equal(back(2).label, 'Massive Attack');

    await back(2).goBack();
    await navigate('/library/albums?sort=name', { replace: true });
    const grid = router.state.location;
    record(1);
    await navigate('/library/albums/3');
    assert.equal(back(2).label, 'page.sidebar.albums');
    await back(2).goBack();
    assert.equal(router.state.historyAction, 'POP');
    assert.equal(router.state.location.key, grid.key);
    assert.equal(router.state.location.search, '?sort=name');
    router.dispose();
});

test('direct opens replace the detail, while an unknown prior entry still goes Back', async () => {
    const router = createMemoryRouter([{ path: '*' }], { initialEntries: ['/library/artists/1'] });
    const back = (index) => getBackAction(index, '/library/artists', router.navigate, (key) => key);
    assert.equal(back(0).label, 'page.sidebar.artists');
    await back(0).goBack();
    assert.equal(router.state.historyAction, 'REPLACE');
    assert.equal(router.state.location.pathname, '/library/artists');
    await router.navigate('/library/artists/2');
    assert.equal(back(99).label, 'common.back');
    await back(99).goBack();
    assert.equal(router.state.historyAction, 'POP');
    assert.equal(router.state.location.pathname, '/library/artists');
    router.dispose();
});
