import test from 'node:test';
import assert from 'node:assert/strict';
import { positionAt } from '../js/confetti.js';

test('a piece goes up towards the middle, then falls', () => {
  const piece = { x: 0, y: 700, speedX: 600, speedY: -1500 };
  const [start, up, down] = [0, 0.8, 3.5].map((time) => positionAt(piece, time));
  assert.deepEqual(start, [0, 700]);
  assert.ok(up[0] > 0 && up[1] < start[1]);
  assert.ok(down[0] > up[0] && down[1] > up[1]);
});
