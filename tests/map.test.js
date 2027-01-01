// Run from the project root: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { silhouette } from '../js/map.js';
import { mainRing } from '../js/geo.js';

test('the outline of two adjacent squares ignores their border', () => {
  const left = [[0, 0], [0, 1], [1, 1], [1, 0]];
  const right = [[1, 0], [1, 1], [2, 1], [2, 0]];
  const outlines = silhouette([left, right]);
  assert.equal(outlines.length, 1);
  assert.equal(outlines[0].length, 6);
});

test('the outline of France comes down to the mainland and Corsica', () => {
  const data = new URL('../data/departments.geojson', import.meta.url);
  const rings = JSON.parse(readFileSync(data)).features
    .map(({ geometry }) => mainRing(geometry));
  const large = silhouette(rings).filter((outline) => outline.length > 50);
  assert.equal(large.length, 2);
});
