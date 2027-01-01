import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const racine = new URL('../', import.meta.url);
const page = readFileSync(new URL('index.html', racine), 'utf8');

test('la feuille de style et tous les modules ont le même numéro de version', () => {
  const versions = new Map([...page.matchAll(/"(?:\.\/)?([\w/.-]+\.(?:js|css))\?v=(\d+)"/g)]
    .map(([, fichier, version]) => [fichier, version]));
  const attendus = ['style.css', ...readdirSync(new URL('js', racine)).map((f) => `js/${f}`)];
  assert.deepEqual([...versions.keys()].sort(), attendus.sort());
  assert.equal(new Set(versions.values()).size, 1);
});
