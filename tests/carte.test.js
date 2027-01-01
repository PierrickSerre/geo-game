// À lancer depuis la racine du projet : node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { silhouette } from '../js/carte.js';
import { anneauPrincipal } from '../js/geo.js';

test('la silhouette de deux carrés accolés ignore leur frontière', () => {
  const gauche = [[0, 0], [0, 1], [1, 1], [1, 0]];
  const droite = [[1, 0], [1, 1], [2, 1], [2, 0]];
  const contours = silhouette([gauche, droite]);
  assert.equal(contours.length, 1);
  assert.equal(contours[0].length, 6);
});

test('la silhouette de la France se réduit au continent et à la Corse', () => {
  const donnees = new URL('../data/departements.geojson', import.meta.url);
  const anneaux = JSON.parse(readFileSync(donnees)).features
    .map(({ geometry }) => anneauPrincipal(geometry));
  const grands = silhouette(anneaux).filter((contour) => contour.length > 50);
  assert.equal(grands.length, 2);
});
