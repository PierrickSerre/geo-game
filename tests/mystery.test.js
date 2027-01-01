import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickDaily } from '../js/daily.js';
import { mainRing } from '../js/geo.js';
import {
  centerOf, createMystery, DIRECTIONS, directionBetween, distanceBetween, mysteriesText, mysteryText,
} from '../js/mystery.js';
import { createProgress } from '../js/progress.js';

const file = new URL('../data/departments.geojson', import.meta.url);
const departments = JSON.parse(readFileSync(file, 'utf8')).features
  .map(({ properties, geometry }) => ({ code: properties.code, name: properties.nom, ring: mainRing(geometry) }))
  .sort((a, b) => (a.code < b.code ? -1 : 1));
const play = createMystery(departments);

test('the center of a square, in any direction', () => {
  const square = [[2, 46], [4, 46], [4, 48], [2, 48]];
  for (const ring of [square, [...square].reverse()]) {
    const [x, y] = centerOf(ring);
    assert.ok(Math.abs(x - 3) < 1e-9 && Math.abs(y - 47) < 1e-9);
  }
});

test('real distances and directions', () => {
  const [paris, lyon, brest] = [[2.35, 48.86], [4.84, 45.76], [-4.49, 48.39]];
  assert.ok(Math.abs(distanceBetween(paris, lyon) - 392) < 3);
  assert.equal(DIRECTIONS[directionBetween(paris, lyon)], 'sud-est');
  assert.equal(DIRECTIONS[directionBetween(lyon, paris)], 'nord-ouest');
  assert.equal(DIRECTIONS[directionBetween(paris, brest)], 'ouest');
  assert.equal(DIRECTIONS[directionBetween([2, 46], [2, 48])], 'nord');
});

test('guesses get warmer towards the mystery', () => {
  const game = play('69', 6);
  const [far, closer, neighbor] = ['29', '36', '42'].map((code) => game.guess(code));
  assert.ok(far.proximity < closer.proximity && closer.proximity < neighbor.proximity);
  assert.equal(far.state, 'cold');
  assert.deepEqual([neighbor.state, neighbor.neighbor, far.neighbor], ['hot', true, false]);
  assert.equal(game.guess('42'), null);
  assert.equal(game.left(), 3);
  const found = game.guess('69');
  assert.deepEqual([found.distance, found.direction, found.proximity, found.state], [0, null, 100, 'found']);
  assert.ok(game.isFound() && !game.isLost());
});

test('the game is lost without any try left, unless the last one is right', () => {
  const lost = play('69', 2);
  lost.guess('29');
  assert.ok(!lost.isLost());
  lost.guess('75');
  assert.ok(lost.isLost() && !lost.isFound());
  const saved = play('69', 2);
  saved.guess('29');
  saved.guess('69');
  assert.ok(saved.isFound() && !saved.isLost());
  assert.deepEqual([saved.score(), lost.score()], [2, 3]); // in a duel, the lowest wins
});

test('only the mystery reaches 100 %, and every department can be played', () => {
  for (const { code: target } of departments) {
    const game = play(target, 200);
    for (const { code } of departments) {
      const { proximity, distance } = game.guess(code);
      assert.equal(proximity === 100, code === target);
      assert.ok(proximity >= 0 && Number.isInteger(distance));
    }
  }
});

test('the daily mystery: one per day, without repeats, in its own order', () => {
  const pick = (number, seed) => pickDaily(departments, number, 1, seed)[0].code;
  const codes = Array.from({ length: 96 }, (_, i) => pick(i + 1, 1000));
  assert.equal(new Set(codes).size, 96);
  assert.equal(pick(5, 1000), codes[4]);
  assert.notDeepEqual(codes, codes.map((_, i) => pick(i + 1)));
});

test('shared texts reveal nothing', () => {
  const game = play('69', 6);
  for (const code of ['29', '36', '42', '69']) game.guess(code);
  assert.match(mysteryText(3, game, 'URL'), /^Geografix, mystère n° 3\n🟦.+🟥🟩 4\/6\nURL$/u);
  const lost = play('69', 1);
  lost.guess('29');
  assert.match(mysteryText(3, lost, 'URL'), /🟦 X\/1/u);
  assert.match(mysteriesText(1, 'URL'), /1 département mystère d'affilée/);
  assert.match(mysteriesText(2, 'URL'), /2 départements mystères d'affilée/);
});

test('progress of the daily mystery', () => {
  const storage = { content: null, getItem() { return this.content; }, setItem(_, v) { this.content = v; } };
  const progress = createProgress(storage);
  progress.saveMystery(4, '29', {});
  progress.saveMystery(4, '2A', { found: true });
  assert.deepEqual(progress.getMystery(4), { guesses: ['29', '2A'], streak: 1, finished: true });
  progress.saveMystery(4, '75', {}); // finished: ignored
  assert.equal(progress.getMystery(4).guesses.length, 2);
  assert.deepEqual(progress.getMystery(5), { guesses: [], streak: 1, finished: false });
  progress.saveMystery(5, '69', { found: true });
  assert.equal(progress.getMystery(5).streak, 2);
  assert.equal(progress.getMystery(7).streak, 0); // a day was missed
  progress.saveMystery(6, '69', { lost: true });
  assert.equal(progress.getMystery(6).streak, 0);
  progress.saveMysteries(3);
  progress.saveMysteries(2);
  assert.equal(createProgress(storage).read().mystery.record, 3);
});
