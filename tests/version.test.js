import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const page = readFileSync(new URL('index.html', root), 'utf8');

test('the style sheet and all modules have the same version number', () => {
  const versions = new Map([...page.matchAll(/"(?:\.\/)?([\w/.-]+\.(?:js|css))\?v=(\d+)"/g)]
    .map(([, file, version]) => [file, version]));
  const expected = ['style.css', ...readdirSync(new URL('js', root)).map((f) => `js/${f}`)];
  assert.deepEqual([...versions.keys()].sort(), expected.sort());
  assert.equal(new Set(versions.values()).size, 1);
});
