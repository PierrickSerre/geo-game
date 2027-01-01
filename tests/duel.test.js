import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createDuelStore, decodeDuel, encodeDuel, cleanNickname, challengeText, resultText,
} from '../js/duel.js';
import { mainRing, project } from '../js/geo.js';
import { compare } from '../js/score.js';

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

test('an encoded then decoded duel keeps departments, nicknames and scores', () => {
  for (const players of [[lea], [lea, tom]]) {
    const duel = decodeDuel(encodeDuel({ picks, players }, codes), codes);
    assert.deepEqual(duel.picks, picks);
    assert.deepEqual(duel.players.map((j) => j.nickname), players.map((j) => j.nickname));
    assert.deepEqual(
      duel.players.map((j) => j.rounds.map((m) => m.score)),
      players.map((j) => j.rounds.map((m) => m.score)),
    );
  }
});

test('drawings stay faithful', () => {
  const { players: [copy] } = decodeDuel(encodeDuel({ picks, players: [lea] }, codes), codes);
  copy.rounds.forEach(({ trace }, i) => {
    assert.ok(compare(trace, outline(picks[i])).gap < 0.05);
  });
});

test('the link fits in a message and a URL', () => {
  const link = encodeDuel({ picks, players: [lea, tom] }, codes);
  assert.ok(link.length < 1500);
  assert.match(link, /^[\w-]+$/);
});

test('a cut, altered or made-up link is rejected', () => {
  const link = encodeDuel({ picks, players: [lea] }, codes);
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
  assert.match(challengeText(tom, 'https://x.fr/#d'), /300\/500[^]*https:\/\/x\.fr\/#d$/);
  assert.equal(resultText([lea, tom], 'URL'), 'Duel Geografix\n🟨🟨🟨🟨🟨 300 Tom\n🟩🟥🟨🟩🟥 269 Léa 🎨\nURL');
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
