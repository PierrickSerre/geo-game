import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dailyNumber, timeLeft, shareText, pickDaily, pickDailyRoute,
} from '../js/daily.js';
import { mainRing } from '../js/geo.js';
import { findNeighbors, shortestPath } from '../js/route.js';

const data = new URL('../data/departments.geojson', import.meta.url);
const { features } = JSON.parse(readFileSync(data));
const codes = features.map((f) => f.properties.code).sort();
const departments = codes.map((code) => {
  const { properties, geometry } = features.find((f) => f.properties.code === code);
  return { code, name: properties.nom, ring: mainRing(geometry) };
});

test('the number follows the local date, from morning to evening', () => {
  assert.equal(dailyNumber(new Date(2027, 0, 1, 0, 0)), 1);
  assert.equal(dailyNumber(new Date(2027, 0, 1, 23, 59)), 1);
  assert.equal(dailyNumber(new Date(2027, 0, 2, 0, 0)), 2);
  assert.equal(dailyNumber(new Date(2028, 0, 1, 12, 0)), 366);
});

test('no day skipped or repeated over two years, daylight saving included', () => {
  for (let i = 0; i < 730; i++) assert.equal(dailyNumber(new Date(2027, 0, 1 + i, 2, 30)), i + 1);
});

// If this test fails, ongoing challenges have changed for every player.
test('published picks do not change', () => {
  assert.deepEqual(pickDaily(codes, 1, 5), ['82', '85', '70', '88', '13']);
  assert.deepEqual(pickDaily(codes, 20, 5), ['26', '58', '36', '24', '56']);
});

test('published routes do not change', () => {
  assert.deepEqual([1, 2, 3].map((n) => pickDailyRoute(departments, n)), [['36', '11'], ['91', '12'], ['15', '80']]);
});

test('the daily route gets longer from Monday to Sunday', () => {
  const neighbors = findNeighbors(departments);
  const length = (n) => shortestPath(neighbors, ...pickDailyRoute(departments, n)).length - 2;
  // Challenge no. 4 was on Monday, January 4th.
  assert.deepEqual([4, 5, 6, 7, 8, 9, 10].map(length), [3, 3, 4, 4, 5, 5, 6]);
  assert.equal(length(-3), 3); // wrong clock: Monday too
});

test('each challenge has 5 departments, without repeats for 19 days', () => {
  for (let deck = 0; deck < 10; deck++) {
    const seen = [];
    for (let day = 1; day <= 19; day++) seen.push(...pickDaily(codes, deck * 19 + day, 5));
    assert.equal(seen.length, 95);
    assert.equal(new Set(seen).size, 95);
  }
});

test('a negative number (wrong clock) still gives picks', () => {
  assert.equal(new Set(pickDaily(codes, -7, 5)).size, 5);
});

test('time left before midnight', () => {
  assert.equal(timeLeft(new Date(2027, 0, 1, 18, 48)), '5\u00a0h\u00a012');
  assert.equal(timeLeft(new Date(2027, 0, 1, 23, 52)), '8\u00a0min');
  assert.equal(timeLeft(new Date(2027, 0, 1, 21, 55)), '2\u00a0h\u00a005');
});

test('text to share', () => {
  assert.equal(
    shareText('défi n° 12', [90, 50, 10, 75, 44], 'https://exemple.fr/'),
    'Geografix, défi n° 12\n🟩🟨🟥🟩🟥 269/500\nhttps://exemple.fr/',
  );
});
