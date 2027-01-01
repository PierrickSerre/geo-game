import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuelStore, decodeDuel, encodeDuel } from '../js/duel.js';
import { BADGES, createProfile, levelOf, XP } from '../js/profile.js';
import { createProgress } from '../js/progress.js';
import { baseSettings } from '../js/settings.js';

function fakeStorage(content = null) {
  return {
    content,
    getItem() { return this.content; },
    setItem(_, value) { this.content = value; },
  };
}

function setUp(storage = fakeStorage()) {
  const progress = createProgress(storage);
  const rewards = [];
  const profile = createProfile({
    progress,
    onReward: ({ badge, level }) => rewards.push(badge?.id ?? level),
  });
  return { progress, profile, rewards };
}

test('each level takes longer than the previous one', () => {
  assert.deepEqual(levelOf(0), { level: 1, title: 'Touriste', gained: 0, needed: 100 });
  assert.equal(levelOf(99).level, 1);
  assert.deepEqual(levelOf(100), { level: 2, title: 'Touriste', gained: 0, needed: 150 });
  assert.equal(levelOf(250).level, 3);
  assert.equal(levelOf(250).title, 'Nomade');
  assert.equal(levelOf(1e6).title, 'Légende');
});

test('a game gives experience, and says how much', () => {
  const { profile, rewards } = setUp();
  profile.begin();
  profile.add(XP.drawing(80));
  profile.add(XP.route(true));
  assert.deepEqual(profile.earned(), { from: 0, to: 31 });
  profile.add(70);
  assert.deepEqual(rewards, [2]);
});

test('a badge is earned once', () => {
  const { progress, profile, rewards } = setUp();
  profile.begin();
  for (const code of ['2A', '2B', '2B']) {
    progress.saveRound('classic', code, 50);
    profile.add(0);
  }
  assert.deepEqual(rewards, ['first', 'corsica']);
  assert.deepEqual(profile.read().profile.badges, ['first', 'corsica']);
});

test('the counters of the profile give badges', () => {
  const { profile, rewards } = setUp();
  profile.begin();
  for (let i = 0; i < 3; i += 1) profile.add(0, { duels: 1, victories: 1 });
  assert.deepEqual(rewards, ['duel', 'victories']);
});

test('a player from before the profiles starts with their results, without notifications', () => {
  const storage = fakeStorage();
  const progress = createProgress(storage);
  for (const code of ['22', '29', '35', '56']) progress.saveRound('easy', code, 100);
  progress.saveRoutes(5);
  const { profile, rewards } = setUp(storage);
  const { xp, badges } = profile.read().profile;
  assert.equal(xp, 4 * 20 + 5 * 10);
  assert.deepEqual(badges, ['first', 'brittany', 'precise', 'routes']);
  profile.add(0);
  assert.deepEqual(rewards, []);
});

test('the profile is kept, and cleared with the progress', () => {
  const storage = fakeStorage();
  const { profile } = setUp(storage);
  profile.add(40);
  profile.setAvatar('2A');
  const { progress, profile: next } = setUp(storage);
  assert.equal(next.read().profile.xp, 40);
  assert.equal(next.read().profile.avatar, '2A');
  progress.clear();
  assert.equal(next.read().profile.xp, 0);
  assert.equal(next.read().profile.avatar, null);
});

test('a damaged profile is ignored or repaired', () => {
  const read = (profile) => createProgress(fakeStorage(JSON.stringify({ profile }))).read().profile;
  assert.equal(read({ xp: 'a lot' }), null);
  const repaired = read({ xp: 10, duels: -2, badges: ['first', 3], avatar: '<b>' });
  assert.deepEqual([repaired.duels, repaired.badges, repaired.avatar], [0, ['first'], null]);
});

test('badges have different names and a reachable goal', () => {
  assert.equal(new Set(BADGES.map(({ id }) => id)).size, BADGES.length);
  assert.equal(new Set(BADGES.map(({ name }) => name)).size, BADGES.length);
  const data = setUp().profile.read();
  for (const { goal, count } of BADGES) assert.ok(goal > 0 && count(data) === 0);
});

test('recognizes once the result of a duel sent', () => {
  const codes = ['01', '02', '03', '04', '2A', '75'];
  const player = (nickname, score) => ({ nickname, rounds: [score, 3, 2].map((n) => ({ score: n, codes: ['02'] })) });
  const sent = { mode: 'mystery', settings: baseSettings('duel-mystery'), picks: ['2A', '75', '01'], players: [player('Zoé', 4)] };
  const store = createDuelStore(fakeStorage());
  store.saveSent(sent);
  const received = decodeDuel(encodeDuel({ ...sent, players: [...sent.players, player('Max', 5)] }, codes), codes);
  assert.ok(received, 'readable link');
  const other = { ...received, picks: ['75', '2A', '01'] };
  assert.equal(store.takeSent(other), false);
  assert.equal(store.takeSent(received), true);
  assert.equal(store.takeSent(received), false);
});
