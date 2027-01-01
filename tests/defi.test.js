import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { numeroDuDefi, tempsRestant, texteAPartager, tirerDefi } from '../js/defi.js';

const donnees = new URL('../data/departements.geojson', import.meta.url);
const codes = JSON.parse(readFileSync(donnees)).features.map((f) => f.properties.code).sort();

test('le numéro suit la date locale, du matin au soir', () => {
  assert.equal(numeroDuDefi(new Date(2027, 0, 1, 0, 0)), 1);
  assert.equal(numeroDuDefi(new Date(2027, 0, 1, 23, 59)), 1);
  assert.equal(numeroDuDefi(new Date(2027, 0, 2, 0, 0)), 2);
  assert.equal(numeroDuDefi(new Date(2028, 0, 1, 12, 0)), 366);
});

test('aucun jour sauté ni répété sur deux ans, changements d\'heure compris', () => {
  for (let i = 0; i < 730; i++) assert.equal(numeroDuDefi(new Date(2027, 0, 1 + i, 2, 30)), i + 1);
});

// Si ce test échoue, les défis en cours ont changé pour tous les joueurs.
test('les tirages publiés ne changent pas', () => {
  assert.deepEqual(tirerDefi(codes, 1, 5), ['82', '85', '70', '88', '13']);
  assert.deepEqual(tirerDefi(codes, 20, 5), ['26', '58', '36', '24', '56']);
});

test('chaque défi a 5 départements, sans répétition pendant 19 jours', () => {
  for (let paquet = 0; paquet < 10; paquet++) {
    const vus = [];
    for (let jour = 1; jour <= 19; jour++) vus.push(...tirerDefi(codes, paquet * 19 + jour, 5));
    assert.equal(vus.length, 95);
    assert.equal(new Set(vus).size, 95);
  }
});

test('un numéro négatif (horloge déréglée) donne quand même un tirage', () => {
  assert.equal(new Set(tirerDefi(codes, -7, 5)).size, 5);
});

test('temps restant avant minuit', () => {
  assert.equal(tempsRestant(new Date(2027, 0, 1, 18, 48)), '5\u00a0h\u00a012');
  assert.equal(tempsRestant(new Date(2027, 0, 1, 23, 52)), '8\u00a0min');
  assert.equal(tempsRestant(new Date(2027, 0, 1, 21, 55)), '2\u00a0h\u00a005');
});

test('texte à partager', () => {
  assert.equal(
    texteAPartager('défi n° 12', [90, 50, 10, 75, 44], 'https://exemple.fr/'),
    'Géo-dessin, défi n° 12\n🟩🟨🟥🟩🟥 269/500\nhttps://exemple.fr/',
  );
});
