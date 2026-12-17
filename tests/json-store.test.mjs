import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { JsonStore } from '../src/main/features/core/settings/json-store.ts';

const noopLogger = {
    error: () => {},
    warn: () => {},
};

test('store defaults beat call-site fallback on fresh profiles', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-json-store-'));
    try {
        const store = new JsonStore({
            cwd: dir,
            defaults: {
                lyrics: ['NetEase', 'lrclib.net'],
                window_window_bar_style: 'windows',
            },
            logger: noopLogger,
        });

        assert.equal(store.get('window_window_bar_style', 'linux'), 'windows');
        assert.deepEqual(store.get('lyrics', []), ['NetEase', 'lrclib.net']);
        assert.equal(store.get('unknown_key', 'fallback'), 'fallback');
        assert.equal(store.get('unknown_key'), undefined);
    } finally {
        fs.rmSync(dir, { force: true, recursive: true });
    }
});

test('round-trip persistence, object cloning, delete, and onDidChange', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-json-store-'));
    try {
        const store = new JsonStore({
            cwd: dir,
            defaults: { playbackType: 'web' },
            logger: noopLogger,
        });

        const changes = [];
        const unsub = store.onDidChange('playbackType', (next, prev) => {
            changes.push([prev, next]);
        });

        store.set('playbackType', 'local');
        assert.deepEqual(changes, [['web', 'local']]);

        // Mutating a returned object must not corrupt internal state or skip persistence.
        store.set({ server: { a: '1' } });
        const servers = store.get('server', {});
        servers.b = '2';
        store.set({ server: servers });

        const reloaded = new JsonStore({
            cwd: dir,
            defaults: { playbackType: 'web' },
            logger: noopLogger,
        });
        assert.equal(reloaded.get('playbackType'), 'local');
        assert.deepEqual(reloaded.get('server'), { a: '1', b: '2' });

        reloaded.delete('playbackType');
        assert.equal(reloaded.get('playbackType', 'fallback'), 'web');
        unsub();
    } finally {
        fs.rmSync(dir, { force: true, recursive: true });
    }
});

test('UTF-8 BOM in config.json is parsed cleanly', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-json-store-'));
    try {
        const configPath = path.join(dir, 'config.json');
        fs.writeFileSync(configPath, '\uFEFF{"theme":"light"}', 'utf8');

        const store = new JsonStore({
            cwd: dir,
            defaults: { theme: 'dark' },
            logger: noopLogger,
        });

        assert.equal(store.get('theme'), 'light');
        assert.equal(fs.existsSync(`${configPath}.corrupt`), false);
    } finally {
        fs.rmSync(dir, { force: true, recursive: true });
    }
});

test('corrupt JSON is backed up before any subsequent write', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-json-store-'));
    try {
        const configPath = path.join(dir, 'config.json');
        const corruptContent = '{"server": {"id": "abc"';
        fs.writeFileSync(configPath, corruptContent, 'utf8');

        const store = new JsonStore({
            cwd: dir,
            defaults: { window_window_bar_style: 'windows' },
            logger: noopLogger,
        });

        store.set('window_has_frame', false);

        const backupPath = `${configPath}.corrupt`;
        assert.equal(fs.existsSync(backupPath), true);
        assert.equal(fs.readFileSync(backupPath, 'utf8'), corruptContent);
        assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).window_has_frame, false);
    } finally {
        fs.rmSync(dir, { force: true, recursive: true });
    }
});

test('non-ENOENT read error disables writes so existing path is never wiped', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feishin-json-store-'));
    try {
        // Creating a directory at config.json triggers EISDIR on readFileSync across platforms.
        const configPath = path.join(dir, 'config.json');
        fs.mkdirSync(configPath);

        const store = new JsonStore({
            cwd: dir,
            defaults: { window_window_bar_style: 'windows' },
            logger: noopLogger,
        });

        store.set('window_has_frame', false);
        assert.equal(fs.statSync(configPath).isDirectory(), true);
        assert.equal(fs.existsSync(`${configPath}.corrupt`), false);
    } finally {
        fs.rmSync(dir, { force: true, recursive: true });
    }
});
