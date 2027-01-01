import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mainRing } from '../js/geo.js';
import {
  shortestPath, search, createRun, dailyRouteText, routesText, findNeighbors, pickRoutes,
} from '../js/route.js';

const geojson = JSON.parse(readFileSync(new URL('../data/departments.geojson', import.meta.url)));
const departments = geojson.features
  .map(({ properties: { code, nom: name }, geometry }) => ({ code, name, ring: mainRing(geometry) }))
  .sort((a, b) => (a.code < b.code ? -1 : 1));
const neighbors = findNeighbors(departments);

// Reproducible randomness.
function seeded(seed) {
  let x = seed;
  return () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
}

test('neighbors match the real map', () => {
  const de = (code) => [...neighbors.get(code)].sort().join(' ');
  assert.equal(de('29'), '22 56');
  assert.equal(de('13'), '30 83 84');
  assert.equal(de('75'), '92 93 94');
  assert.equal(de('63'), '03 15 19 23 42 43');
  assert.equal(de('2A'), '2B');
  for (const [code, list] of neighbors) for (const v of list) assert.ok(neighbors.get(v).has(code));
});

test('the path is the shortest, and Corsica is isolated', () => {
  assert.deepEqual(shortestPath(neighbors, '29', '35').length, 3);
  assert.deepEqual(shortestPath(neighbors, '06', '13'), ['06', '83', '13']);
  assert.equal(shortestPath(neighbors, '83', '2A'), null);
  // A department already named is preferred.
  assert.deepEqual(shortestPath(neighbors, '29', '35', new Set(['56'])), ['29', '56', '35']);
  assert.deepEqual(shortestPath(neighbors, '29', '35', new Set(['22'])), ['29', '22', '35']);
});

test('a perfect route gives one try back, and routes get longer', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const run = createRun(departments, { random: seeded(seed) });
    for (let n = 0; n < 16; n++) {
      assert.equal(run.minimum, Math.min(2 + Math.floor(n / 2), 8));
      assert.equal(run.tries, 4 + n + run.minimum);
      for (const code of run.missing()) assert.equal(run.guess(code), 'good');
      assert.ok(run.linked && run.isPerfect() && !run.lost);
      assert.equal(run.tries, 5 + n);
      assert.equal(run.completed, n + 1);
      run.next();
    }
  }
});

test('uncounted tries and wrong tries', () => {
  const run = createRun(departments, { random: seeded(3) });
  const { tries } = run;
  assert.equal(run.guess(run.start), 'already');
  assert.equal(run.guess('2A'), 'isolated');
  assert.equal(run.tries, tries);
  const useful = new Set(run.bestRoute());
  for (const { code } of departments) {
    if (run.lost) break;
    const gap = shortestPath(neighbors, run.start, code)?.length ?? 0;
    if (!useful.has(code) && gap > 7) assert.equal(run.guess(code), 'far');
  }
  assert.ok(run.lost && !run.linked);
  assert.equal(run.tries, 0);
  assert.equal(run.completed, 0);
  assert.equal(run.missing().length, run.minimum);
});

test('the distance is a setting: length of the first routes, up to the same limit', () => {
  for (const steps of [4, 6]) {
    const run = createRun(departments, { steps, random: seeded(5) });
    for (let n = 0; n < 12; n++) {
      assert.equal(run.minimum, Math.min(steps + Math.floor(n / 2), 8));
      for (const code of run.missing()) run.guess(code);
      run.next();
    }
  }
});

test('the spare tries are a setting, and a run can end before they run out', () => {
  for (const spare of [2, 8]) {
    const run = createRun(departments, { spare, random: seeded(4) });
    assert.equal(run.tries, spare + run.minimum);
    run.giveUp();
    assert.ok(run.lost && !run.linked && !run.canHint());
    assert.equal(run.missing().length, run.minimum);
  }
});

test('the hint costs two tries and prevents a perfect route', () => {
  const run = createRun(departments, { random: seeded(8) });
  const { tries } = run;
  while (run.canHint() && !run.linked) run.hint();
  assert.ok(run.linked);
  assert.equal(run.tries, tries - 2 * run.minimum);
  assert.ok(!run.isPerfect() && !run.canHint());
});

test('routes of a duel: the lengths asked for, never the same end twice', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const routes = pickRoutes(departments, [6, 7, 8], seeded(seed));
    assert.deepEqual(routes.map(([a, b]) => shortestPath(neighbors, a, b).length - 2), [6, 7, 8]);
    assert.equal(new Set(routes.flat()).size, 6);
  }
});

test('score of a route in a duel: tries beyond the minimum', () => {
  const start = () => createRun(departments, { spare: 2, route: ['29', '35'] });
  const perfect = start();
  assert.deepEqual([perfect.start, perfect.end, perfect.minimum, perfect.tries], ['29', '35', 1, 3]);
  perfect.guess('56');
  assert.equal(perfect.excess(), 0);
  const wrong = start();
  wrong.guess('13');
  wrong.guess('22');
  assert.equal(wrong.excess(), 1);
  const helped = start();
  helped.hint();
  assert.ok(helped.linked);
  assert.equal(helped.excess(), 1);
  const lost = start();
  for (const code of ['13', '06', '67']) lost.guess(code);
  assert.ok(lost.lost);
  assert.equal(lost.excess(), 3); // worse than any completed route
});

test('the search accepts accents, hyphens, numbers and partial names', () => {
  const exact = (input) => search(departments, input).exact?.code ?? null;
  const names = (input) => search(departments, input).suggestions.map((d) => d.name);
  assert.equal(exact('cote dor'), '21');
  assert.equal(exact("Côte-d'Or"), '21');
  assert.equal(exact('LOIRE'), '42'); // and not Loire-Atlantique
  assert.equal(exact('belfort'), '90');
  assert.equal(exact('2a'), '2A');
  assert.equal(exact('35'), '35');
  assert.equal(exact('haute'), null);
  assert.equal(exact('xyz'), null);
  assert.equal(exact('  '), null);
  assert.equal(names('loire')[0], 'Loire');
  assert.equal(names('savoie')[0], 'Savoie');
  assert.ok(names('sav').includes('Haute-Savoie'));
  for (const { code, name } of departments) {
    assert.equal(exact(name), code);
    assert.equal(exact(code), code);
  }
});

test('the shared text agrees with the count', () => {
  assert.match(routesText(1, 'URL'), /1 trajet d'affilée/);
  assert.match(routesText(4, 'URL'), /4 trajets d'affilée.*\nURL$/);
});

test('the text of the daily route gives nothing away', () => {
  const names = new Map(departments.map(({ code, name }) => [code, name]));
  const text = (guesses) => {
    const run = createRun(departments, { route: ['29', '35'], spare: 1 });
    for (const code of guesses) run.guess(code);
    return dailyRouteText(7, run, names, 'URL');
  };
  assert.equal(text(['56']), 'Geografix, trajet du jour n° 7\nFinistère → Ille-et-Vilaine\n🟩 parfait !\nURL');
  assert.match(text(['13', '22']), /\n🟥🟩 1 en trop\n/);
  assert.match(text(['13', '06']), /\n🟥🟥 perdu\n/);
});
