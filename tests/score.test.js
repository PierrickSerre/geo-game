// À lancer depuis la racine du projet : node --test tests/score.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anneauPrincipal, projeter } from '../js/geo.js';
import { comparer, convertirEnScore, reechantillonner } from '../js/score.js';

const donnees = new URL('../data/departements.geojson', import.meta.url);
const contours = JSON.parse(readFileSync(donnees)).features
  .map(({ geometry }) => projeter(anneauPrincipal(geometry)));
const cercle = Array.from({ length: 100 }, (_, i) => {
  const angle = (i / 100) * 2 * Math.PI;
  return [Math.cos(angle), Math.sin(angle)];
});
const rectangle = [[0, 0], [3, 0], [3, 1], [0, 1]];

test('un contour identique vaut 100', () => {
  for (const contour of contours) assert.equal(comparer(contour, contour).score, 100);
});

test('la taille, la position, le sens et le point de départ ne comptent pas', () => {
  for (const contour of contours) {
    const autre = contour.map(([x, y]) => [x * 7 + 100, y * 7 - 50]).reverse();
    const decale = [...autre.slice(10), ...autre.slice(0, 10)];
    assert.ok(comparer(decale, contour).score >= 99);
  }
});

test('la rotation compte', () => {
  const tourne = rectangle.map(([x, y]) => [-y, x]);
  assert.ok(comparer(tourne, rectangle).score < 20);
});

test('un cercle rapporte peu en moyenne', () => {
  const total = contours.reduce((s, contour) => s + comparer(cercle, contour).score, 0);
  assert.ok(total / contours.length < 45);
});

test('le score est borné entre 0 et 100', () => {
  assert.equal(convertirEnScore(0), 100);
  assert.equal(convertirEnScore(10), 0);
});

test('le rééchantillonnage donne des points équidistants', () => {
  const points = reechantillonner([[0, 0], [1, 0], [1, 1], [0, 1]], 8);
  const attendus = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
  assert.deepEqual(points, attendus);
});
