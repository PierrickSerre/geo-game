import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettings, isRanked, SETTINGS } from '../js/settings.js';

function fakeStorage(content = null) {
  return {
    content,
    getItem() { return this.content; },
    setItem(_, value) { this.content = value; },
  };
}

test('the first settings are the ones used for records', () => {
  const settings = createSettings(fakeStorage());
  for (const mode of Object.keys(SETTINGS)) assert.ok(isRanked(mode, settings.get(mode)));
  assert.deepEqual(settings.get('draw'), { preview: 0, rounds: 5, seconds: 0 });
  assert.deepEqual(settings.get('route'), { steps: 2, borders: 1, spare: 4, seconds: 0 });
  assert.equal(settings.get('duel-route').steps, 4);
});

test('choices are kept, separately for each mode', () => {
  const storage = fakeStorage();
  createSettings(storage).set('draw', 'seconds', 15);
  const settings = createSettings(storage);
  assert.equal(settings.get('draw').seconds, 15);
  assert.equal(settings.get('route').seconds, 0);
});

test('only the preview leaves the game ranked', () => {
  const base = createSettings(fakeStorage()).get('draw');
  assert.ok(isRanked('draw', { ...base, preview: 3 }));
  assert.ok(!isRanked('draw', { ...base, rounds: 10 }));
  assert.ok(!isRanked('draw', { ...base, seconds: 5 }));
});

test('unknown or damaged content goes back to the base settings', () => {
  const settings = createSettings(fakeStorage('{"draw":{"rounds":999,"preview":"3"},"route":null}'));
  assert.deepEqual(settings.get('draw'), { preview: 0, rounds: 5, seconds: 0 });
  assert.equal(createSettings(fakeStorage('{broken')).get('route').spare, 4);
  settings.set('draw', 'rounds', -1);
  assert.equal(settings.get('draw').rounds, 5);
});

test('remembers the demos already shown', () => {
  const storage = fakeStorage();
  createSettings(storage).markSeen('route');
  const settings = createSettings(storage);
  settings.set('draw', 'seconds', 15);
  assert.deepEqual(['draw', 'route', 'mystery'].map(settings.isSeen), [false, true, false]);
  const damaged = createSettings(fakeStorage('{"seen":"route"}'));
  assert.equal(damaged.isSeen('route'), false);
});
