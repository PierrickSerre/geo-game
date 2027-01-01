import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreNotes, SOUNDS } from '../js/sound.js';

const check = (notes) => {
  for (const [pitch, at, volume, length = 0.1] of notes) {
    assert.ok(Number.isInteger(pitch) && pitch >= 50 && pitch <= 96, `pitch ${pitch}`);
    assert.ok(at >= 0 && length > 0);
    assert.ok(volume > 0 && volume <= 0.5);
  }
};

test('sounds are short and within a comfortable range', () => {
  for (const notes of Object.values(SOUNDS)) {
    check(notes);
    assert.ok(Math.max(...notes.map(([, at]) => at)) < 0.7);
  }
});

test('the notes of a score go up, then give its level', () => {
  const notes = scoreNotes(80, 1.5, 'high');
  check(notes);
  const climb = notes.slice(0, -SOUNDS.high.length);
  assert.ok(climb.length > 10);
  climb.slice(1).forEach(([pitch], i) => assert.ok(pitch >= climb[i][0]));
  assert.ok(climb.every(([, at]) => at < 1.5));
  assert.equal(notes.at(-SOUNDS.high.length)[1], 1.5);
  // Nothing to count: the level alone.
  assert.equal(scoreNotes(0, 1.5, 'low').length, SOUNDS.low.length);
  assert.equal(scoreNotes(80, 0, 'high').length, SOUNDS.high.length);
});

test('every sound played by the game exists', () => {
  for (const file of ['game', 'clock', 'route-screen', 'mystery-screen', 'preferences', 'sound']) {
    const code = readFileSync(new URL(`../js/${file}.js`, import.meta.url), 'utf8');
    for (const [, argument] of code.matchAll(/playSound\(([^)]*)/g)) {
      for (const [, name] of argument.matchAll(/'([a-z]\w*)'/gi)) assert.ok(SOUNDS[name], `${file}: ${name}`);
    }
  }
  // States of a guess, whose name is that of their sound.
  for (const state of ['good', 'detour', 'far', 'hint', 'hot', 'warm', 'cool', 'cold']) assert.ok(SOUNDS[state]);
});
