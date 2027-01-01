import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHash, PAGES, readHash } from '../js/navigation.js';

test('each page has its own address', () => {
  for (const page of PAGES) assert.deepEqual(readHash(pageHash(page)), { page, playing: false });
});

test('an empty or unknown address leads to the home page', () => {
  for (const hash of ['', '#', '#/', '#/unknown', '#top']) {
    assert.deepEqual(readHash(hash), { page: 'home', playing: false });
  }
});

test('the former address of the map leads to the profile', () => {
  assert.deepEqual(readHash('#/map'), { page: 'profile', playing: false });
});

test('recognizes a game in progress and a duel', () => {
  assert.deepEqual(readHash('#/route/play'), { page: 'route', playing: true });
  assert.deepEqual(readHash('#duel=AbC-_9'), { duel: 'AbC-_9', playing: false });
  assert.deepEqual(readHash('#duel=AbC-_9&play'), { duel: 'AbC-_9', playing: true });
});
