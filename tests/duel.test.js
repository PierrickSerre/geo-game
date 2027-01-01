import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createDuelStore, decodeDuel, encodeDuel, cleanNickname, challengeText, compareScores, DUEL_MODES,
  resultText, roundLevel, roundVerdict,
} from '../js/duel.js';
import { mainRing, project } from '../js/geo.js';
import { compare } from '../js/score.js';
import { baseSettings, SETTINGS } from '../js/settings.js';

const data = new URL('../data/departments.geojson', import.meta.url);
const departments = JSON.parse(readFileSync(data)).features
  .map(({ properties, geometry }) => ({ code: properties.code, outline: project(mainRing(geometry)) }))
  .sort((a, b) => (a.code < b.code ? -1 : 1));
const codes = departments.map((d) => d.code);
const picks = ['29', '2A', '75', '01', '95'];
const outline = (code) => departments.find((d) => d.code === code).outline;
const player = (nickname, scores) => ({
  nickname,
  rounds: scores.map((score, i) => ({ score, trace: outline(picks[i]) })),
});
const lea = player('Léa 🎨', [100, 0, 50, 75, 44]);
const tom = player('Tom', [60, 60, 60, 60, 60]);
const draw = { mode: 'draw', settings: baseSettings('duel-draw'), picks };
const route = {
  mode: 'route',
  settings: { steps: 6, borders: 0, spare: 8, seconds: 90 },
  picks: [['29', '35'], ['06', '69'], ['59', '31']],
  players: [
    { nickname: 'Léa', rounds: [{ score: 0, codes: ['56'] }, { score: 9, codes: [] }, { score: 3, codes: ['62', '80', '2A'] }] },
    { nickname: 'Tom', rounds: [{ score: 1, codes: ['22', '56'] }, { score: 2, codes: ['04'] }, { score: 9, codes: ['01'] }] },
  ],
};
const mystery = {
  mode: 'mystery',
  settings: { borders: 1, arrows: 0, tries: 4 },
  picks: ['69', '2A', '95'],
  players: [
    { nickname: 'Léa', rounds: [{ score: 1, codes: ['69'] }, { score: 5, codes: ['01', '02', '03', '04'] }, { score: 2, codes: ['75', '95'] }] },
  ],
};
// A link sent by the first version of the game.
const OLD_LINK = [
  'ARscSwBfAQRMw6lhZM4N2ifZPtlX5XDhi8WZzLHfwvfJ_N7p7OP_xfeq9Jbah-Zv5Gb4Tu9L0zS9GLkgrT2lW6Zbiz5_',
  'Lo0keS9pQnFfb1hqRGdBWCVjCmYDTggxIyQ4F1MJbAmIAZcKrBS7AAAyAEQFVgtoDm8efyeMMpVDnFOsWq1usH65iciE',
  'zpLPpsy3v8LAxsLRt-Gt763_nfyW74bodOFm1lnJZLxzsWGqVqNKn1GTW4RZdEd5O3NBaElaTU9BQzU4MCVDHz8UNQgy',
  'zZDbk-iW9pn_of-v_732wufD2r7NucCztLWnvJvDjcZ_xXHFZL9XuUq0Pa4xpyWgGJkMkgCLAH8EcQ9pG2EoXjVgQVhM',
  'T1dHYj5vO307izqaOqg5sUK4Tr9ax2fLdMyCSwhlDVEVPRspIBUxD0QTVBNkH2wrdzuEQ4xOnEOqQrVOyk7YQ-Qy9Cn_',
  'N_ZK71TdXtxvznvBf8GUxKi_vLvRsN6q7p3wluGH03zCcbNkwFbPRcQwxSC_Gq4MqQCeAooFdyz_ff6K9JXtoOGq1K_G',
  'qbqur7Giupm9l7CQpYWdepdsnWCUUpFGkT-NO4EvgyOGFocLfQB7B20NXw9PFkIgSiVXNFVCWVBZXlRrU3hKhFGTV6BY',
  'rF62U8Fd0GDfZuZx8nVUpg',
].join('');

test('route and mystery duels keep their settings, picks and departments named', () => {
  for (const duel of [route, { ...route, players: [route.players[0]] }, mystery]) {
    const link = encodeDuel(duel, codes);
    assert.deepEqual(decodeDuel(link, codes), duel);
    assert.ok(link.length < 200);
  }
});

test('links of the first version still work', () => {
  const duel = decodeDuel(OLD_LINK, codes);
  assert.equal(duel.mode, 'draw');
  assert.deepEqual(duel.settings, { preview: 0, seconds: 0 });
  assert.deepEqual(duel.picks, picks);
  assert.equal(duel.players[0].nickname, 'Léa');
  assert.deepEqual(duel.players[0].rounds.map(({ score }) => score), [100, 0, 50, 75, 44]);
});

test('a round without any drawing, when time was up', () => {
  const rounds = lea.rounds.map((round, i) => (i === 1 ? { score: 0, trace: null } : round));
  const settings = { preview: 3, seconds: 5 };
  const duel = decodeDuel(encodeDuel({ ...draw, settings, players: [{ nickname: 'Léa', rounds }] }, codes), codes);
  assert.deepEqual(duel.settings, settings);
  assert.deepEqual(duel.players[0].rounds[1], { score: 0, trace: null });
  assert.ok(duel.players[0].rounds[2].trace.length > 0);
});

test('impossible rules or routes are rejected', () => {
  const rejects = (duel) => assert.equal(decodeDuel(encodeDuel(duel, codes), codes), null);
  rejects({ ...route, settings: { ...route.settings, spare: 3 } });
  rejects({ ...route, settings: { ...route.settings, steps: 5 } });
  rejects({ ...route, picks: [['29', '29'], ['06', '69'], ['59', '31']] });
  rejects({ ...route, picks: [['29', '2A'], ['06', '69'], ['59', '31']] });
  rejects({ ...mystery, picks: ['69', '69', '95'] });
  rejects({ ...mystery, players: [{ nickname: 'Léa', rounds: mystery.players[0].rounds.map((r) => ({ ...r, score: 6 })) }] });
});

test('the lowest score wins, except for drawings', () => {
  assert.ok(compareScores('draw', 80, 60) > 0);
  for (const mode of ['route', 'mystery']) assert.ok(compareScores(mode, 1, 3) > 0);
  assert.equal(compareScores('route', 2, 2), 0);
  assert.equal(roundVerdict('draw', 80, 60), 'Gagné, 80 à 60');
  assert.equal(roundVerdict('route', 1, 3), 'Gagné : 1 en trop contre 3');
  assert.equal(roundVerdict('mystery', 1, 1), 'Égalité : 1 essai partout');
  assert.equal(roundVerdict('mystery', 7, 2), 'Perdu : 7 essais contre 2');
});

test('color of a round', () => {
  const levels = (mode, scores, settings) => scores.map((score) => roundLevel(mode, score, settings));
  assert.deepEqual(levels('draw', [80, 50, 10]), ['high', 'medium', 'low']);
  assert.deepEqual(levels('route', [0, 1, 4, 5], { spare: 4 }), ['high', 'medium', 'medium', 'low']);
  assert.deepEqual(levels('mystery', [1, 3, 4, 6, 7], { tries: 6 }), ['high', 'high', 'medium', 'medium', 'low']);
});

test('every duel mode can be chosen, with its settings', () => {
  assert.deepEqual(SETTINGS.duel.mode.options.map(([mode]) => mode), Object.keys(DUEL_MODES));
  for (const mode of Object.keys(DUEL_MODES)) assert.ok(SETTINGS[`duel-${mode}`]);
});

test('an encoded then decoded duel keeps departments, nicknames and scores', () => {
  for (const players of [[lea], [lea, tom]]) {
    const duel = decodeDuel(encodeDuel({ ...draw, players }, codes), codes);
    assert.deepEqual(duel.picks, picks);
    assert.deepEqual(duel.players.map((j) => j.nickname), players.map((j) => j.nickname));
    assert.deepEqual(
      duel.players.map((j) => j.rounds.map((m) => m.score)),
      players.map((j) => j.rounds.map((m) => m.score)),
    );
  }
});

test('drawings stay faithful', () => {
  const { players: [copy] } = decodeDuel(encodeDuel({ ...draw, players: [lea] }, codes), codes);
  copy.rounds.forEach(({ trace }, i) => {
    assert.ok(compare(trace, outline(picks[i])).gap < 0.05);
  });
});

test('the link fits in a message and a URL', () => {
  const link = encodeDuel({ ...draw, players: [lea, tom] }, codes);
  assert.ok(link.length < 1500);
  assert.match(link, /^[\w-]+$/);
});

test('a cut, altered or made-up link is rejected', () => {
  const link = encodeDuel({ ...draw, players: [lea] }, codes);
  for (let n = 0; n < link.length; n += 7) assert.equal(decodeDuel(link.slice(0, n), codes), null);
  for (let n = 0; n < link.length - 2; n += 11) {
    const other = link[n] === 'A' ? 'B' : 'A';
    assert.equal(decodeDuel(link.slice(0, n) + other + link.slice(n + 1), codes), null);
  }
  for (const fake of ['', 'abc', '%%%', 'é', 'A'.repeat(700)]) assert.equal(decodeDuel(fake, codes), null);
});

test('the nickname is cleaned', () => {
  assert.equal(cleanNickname('  Jean \n\u0000 Paul '), 'Jean Paul');
  assert.equal(cleanNickname('abcdefghijklmnop'), 'abcdefghijkl');
  assert.equal(cleanNickname('\u200b  '), '');
});

test('shared messages', () => {
  assert.match(challengeText('draw', tom, 'https://x.fr/#d'), /300\/500[^]*https:\/\/x\.fr\/#d$/);
  assert.match(challengeText('route', route.players[0], 'URL'), /3 trajets.*, 12 départements en trop\./);
  assert.match(challengeText('mystery', mystery.players[0], 'URL'), /3 départements mystères, 8 essais\./);
  assert.equal(resultText(route, 'URL'), 'Duel Geografix, trajet\n🟩🟥🟨 12 en trop Léa\n🟨🟨🟥 12 en trop Tom\nURL');
  assert.equal(resultText({ ...draw, players: [lea, tom] }, 'URL'), 'Duel Geografix\n🟨🟨🟨🟨🟨 300 Tom\n🟩🟥🟨🟩🟥 269 Léa 🎨\nURL');
});

test('store: nickname and duels already played', () => {
  const storage = { content: null, getItem() { return this.content; }, setItem(_, v) { this.content = v; } };
  const link = (i) => `${'x'.repeat(40)}${i}`;
  createDuelStore(storage).saveNickname('Tom');
  for (let i = 10; i < 35; i++) createDuelStore(storage).saveResult(link(i), `resultat${i}`);
  const store = createDuelStore(storage);
  assert.equal(store.getNickname(), 'Tom');
  assert.equal(store.getResult(link(34)), 'resultat34');
  assert.equal(store.getResult(link(10)), null); // only the last 20
  storage.content = '{broken';
  assert.equal(createDuelStore(storage).getNickname(), '');
});

test('the store keeps what was saved under the old French names', () => {
  const contents = { 'geo-game.duels': JSON.stringify({ pseudo: 'Tom', joues: [['a', 'result']] }) };
  const storage = {
    getItem: (key) => contents[key] ?? null,
    setItem: (key, value) => { contents[key] = value; },
  };
  const store = createDuelStore(storage);
  assert.equal(store.getNickname(), 'Tom');
  assert.equal(store.getResult('a'), 'result');
  store.saveNickname('Zoé');
  assert.equal(createDuelStore(storage).getNickname(), 'Zoé');
  assert.equal(createDuelStore(storage).getResult('a'), 'result');
});
