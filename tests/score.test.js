// Run from the project root: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mainRing, project } from '../js/geo.js';
import { compare, toScore, resample } from '../js/score.js';

const data = new URL('../data/departments.geojson', import.meta.url);
const outlines = JSON.parse(readFileSync(data)).features
  .map(({ geometry }) => project(mainRing(geometry)));
const circle = Array.from({ length: 100 }, (_, i) => {
  const angle = (i / 100) * 2 * Math.PI;
  return [Math.cos(angle), Math.sin(angle)];
});
const rectangle = [[0, 0], [3, 0], [3, 1], [0, 1]];

test('an identical outline is worth 100', () => {
  for (const outline of outlines) assert.equal(compare(outline, outline).score, 100);
});

test('size, position, direction and starting point do not matter', () => {
  for (const outline of outlines) {
    const other = outline.map(([x, y]) => [x * 7 + 100, y * 7 - 50]).reverse();
    const shifted = [...other.slice(10), ...other.slice(0, 10)];
    assert.ok(compare(shifted, outline).score >= 99);
  }
});

test('rotation matters', () => {
  const rotated = rectangle.map(([x, y]) => [-y, x]);
  assert.ok(compare(rotated, rectangle).score < 20);
});

test('a circle scores low on average', () => {
  const total = outlines.reduce((s, outline) => s + compare(circle, outline).score, 0);
  assert.ok(total / outlines.length < 45);
});

test('the score stays between 0 and 100', () => {
  assert.equal(toScore(0), 100);
  assert.equal(toScore(10), 0);
});

test('resampling gives evenly spaced points', () => {
  const points = resample([[0, 0], [1, 0], [1, 1], [0, 1]], 8);
  const expected = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
  assert.deepEqual(points, expected);
});
