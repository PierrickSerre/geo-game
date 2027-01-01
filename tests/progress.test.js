import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgress } from '../js/progress.js';

function fakeStorage(content = null) {
  return {
    content,
    getItem() { return this.content; },
    setItem(_, value) { this.content = value; },
  };
}

test('keeps the best score of each department and returns the previous one', () => {
  const progress = createProgress(fakeStorage());
  assert.equal(progress.saveRound('classic', '29', 60), null);
  assert.equal(progress.saveRound('classic', '29', 80), 60);
  assert.equal(progress.saveRound('classic', '29', 40), 80);
  assert.deepEqual(progress.read().classic.scores, { 29: 80 });
});

test('a score of 0 counts as a drawn department', () => {
  const progress = createProgress(fakeStorage());
  progress.saveRound('classic', '2A', 0);
  assert.deepEqual(progress.read().classic.scores, { '2A': 0 });
});

test('keeps the record, separately for each mode', () => {
  const progress = createProgress(fakeStorage());
  assert.equal(progress.saveGame('easy', 400), null);
  assert.equal(progress.saveGame('easy', 300), 400);
  assert.equal(progress.read().easy.record, 400);
  assert.equal(progress.read().classic.record, null);
});

test('finds the progress again on the next visit', () => {
  const storage = fakeStorage();
  createProgress(storage).saveRound('easy', '75', 50);
  const { easy, lastMode } = createProgress(storage).read();
  assert.deepEqual(easy.scores, { 75: 50 });
  assert.equal(lastMode, 'easy');
});

test('ignores damaged content', () => {
  for (const content of ['{not json', '42', 'null', '{"classic":{"record":"x","scores":{"29":999,"35":70}}}']) {
    const { classic } = createProgress(fakeStorage(content)).read();
    assert.equal(classic.record, null);
    assert.equal(classic.scores[29], undefined);
  }
});

test('works in memory when storage is blocked', () => {
  const blocked = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  };
  for (const storage of [null, blocked]) {
    const progress = createProgress(storage);
    progress.saveRound('classic', '29', 60);
    assert.equal(progress.saveRound('classic', '29', 70), 60);
  }
});

test('clear resets everything', () => {
  const progress = createProgress(fakeStorage());
  progress.saveRound('classic', '29', 60);
  progress.saveGame('classic', 300);
  progress.clear();
  assert.deepEqual(progress.read().classic, { record: null, scores: {} });
});

const round = (score) => ({ score, trace: [[0, 0], [1, 0], [1, 1]] });
const playDaily = (progress, number) => {
  for (let i = 0; i < 5; i++) progress.saveDaily(number, round(50));
};

test('a started challenge is found again, and disappears the next day', () => {
  const storage = fakeStorage();
  createProgress(storage).saveDaily(3, round(70));
  assert.deepEqual(createProgress(storage).getDaily(3).results, [round(70)]);
  assert.deepEqual(createProgress(storage).getDaily(4).results, []);
});

test('a finished challenge cannot be played again', () => {
  const progress = createProgress(fakeStorage());
  playDaily(progress, 3);
  progress.saveDaily(3, round(100));
  assert.equal(progress.getDaily(3).results.length, 5);
  assert.equal(progress.getDaily(3).streak, 1);
});

test('the streak counts consecutive days and restarts at 1 after a miss', () => {
  const progress = createProgress(fakeStorage());
  playDaily(progress, 3);
  playDaily(progress, 4);
  assert.equal(progress.getDaily(4).streak, 2);
  assert.equal(progress.getDaily(5).streak, 2); // not lost yet
  assert.equal(progress.getDaily(6).streak, 0);
  playDaily(progress, 6);
  assert.equal(progress.getDaily(6).streak, 1);
});

test('a damaged challenge is ignored', () => {
  const content = JSON.stringify({ daily: { number: 3, results: [{ score: 50, trace: 'x' }], streak: 'y' } });
  assert.deepEqual(createProgress(fakeStorage(content)).getDaily(3), { results: [], streak: 0 });
});

test('the route record never goes down, and is found again', () => {
  const storage = fakeStorage();
  createProgress(storage).saveRoutes(4);
  createProgress(storage).saveRoutes(2);
  assert.equal(createProgress(storage).read().routes, 4);
  assert.equal(createProgress(fakeStorage('{"routes":"x"}')).read().routes, 0);
});

test('progress saved under the old French names is kept', () => {
  const contents = {
    'geo-game.progression': JSON.stringify({
      dernierMode: 'facile',
      classique: { record: 384, scores: { 29: 83 } },
      facile: { record: null, scores: {} },
      defi: { numero: 3, resultats: [round(70)], dernierFini: 2, serie: 2 },
      trajets: 7,
    }),
  };
  const storage = {
    getItem: (key) => contents[key] ?? null,
    setItem: (key, value) => { contents[key] = value; },
  };
  const progress = createProgress(storage);
  assert.deepEqual(progress.read().classic, { record: 384, scores: { 29: 83 } });
  assert.equal(progress.read().lastMode, 'easy');
  assert.equal(progress.read().routes, 7);
  assert.deepEqual(progress.getDaily(3), { results: [round(70)], streak: 2 });
  progress.saveRoutes(9);
  assert.equal(createProgress(storage).read().routes, 9);
  assert.equal(createProgress(storage).read().classic.record, 384);
  progress.clear(); // the old content must not come back
  assert.equal(createProgress(storage).read().classic.record, null);
});

test('knows which modes were already played', () => {
  const progress = createProgress(fakeStorage());
  const played = () => ['draw', 'route', 'mystery'].map(progress.hasPlayed);
  assert.deepEqual(played(), [false, false, false]);
  progress.saveRound('easy', '29', 0);
  assert.deepEqual(played(), [true, false, false]);
  progress.saveRoutes(1);
  progress.saveMystery(12, '29', { found: false, lost: false });
  assert.deepEqual(played(), [true, true, true]);
});

test('the daily route resumes, and its streak stops when it is lost', () => {
  const storage = fakeStorage();
  const progress = createProgress(storage);
  const play = (number, end) => progress.saveDailyRoute(number, { code: '49', hint: false }, end);
  const going = { found: false, lost: false };
  const linked = { found: true, lost: false };
  play(1, going);
  assert.deepEqual(createProgress(storage).getDailyRoute(1), {
    guesses: [{ code: '49', hint: false }], streak: 0, finished: false,
  });
  play(1, linked);
  play(1, linked); // already finished: ignored
  assert.equal(progress.getDailyRoute(1).guesses.length, 2);
  play(2, linked);
  assert.deepEqual([progress.getDailyRoute(2).streak, progress.getDailyRoute(3).streak], [2, 2]);
  assert.equal(progress.getDailyRoute(4).streak, 0); // a day was missed
  play(3, { found: false, lost: true });
  assert.deepEqual([progress.getDailyRoute(3).streak, progress.getDailyRoute(3).finished], [0, true]);
  assert.equal(progress.getMystery(3).finished, false);
  const damaged = createProgress(fakeStorage('{"dailyRoute":{"number":1,"guesses":["49"]}}'));
  assert.deepEqual(damaged.getDailyRoute(1).guesses, []);
});
