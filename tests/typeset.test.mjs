import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { isAllCaps, typeset } = (await runnerImport('./src/renderer/utils/typeset.ts')).module;

test('straight quotes become typographic ones', () => {
    for (const [input, output] of [
        ["THAT'S WHY", 'THAT’S WHY'],
        ['singles "Godstained", "Monday"', 'singles “Godstained”, “Monday”'],
        ['東京"Hello"', '東京“Hello”'],
        ['Blue Monday (12" Mix)', 'Blue Monday (12" Mix)'],
        ['7" and 12" versions', '7" and 12" versions'],
        ['"The 12" Mix"', '“The 12" Mix”'],
        ['"Track 7" and "1999"', '“Track 7” and “1999”'],
        ['"1999"/"2000", "7","12"', '“1999”/“2000”, “7”,“12”'],
        ["Rock 'n' Roll in the '90s", 'Rock ’n’ Roll in the ’90s'],
        ["('Heroes')", '(‘Heroes’)'],
        ["Livin' on the Dancers' Floor", 'Livin’ on the Dancers’ Floor'],
        ['Bjo\u0308rk', 'Björk'],
        ['丸の内サディスティック', '丸の内サディスティック'],
    ]) {
        assert.equal(typeset(input), output);
    }
});

test('only cased text counts as all caps', () => {
    assert.ok(isAllCaps('NO QUESTIONS ASKED'));
    assert.ok(isAllCaps('ŻÓŁĆ (2024)'));
    for (const text of ['Monday', '警告', '1999', '警告 feat. A']) assert.ok(!isAllCaps(text));
});
