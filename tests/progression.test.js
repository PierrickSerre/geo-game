import test from 'node:test';
import assert from 'node:assert/strict';
import { creerProgression } from '../js/progression.js';

function fauxStockage(contenu = null) {
  return {
    contenu,
    getItem() { return this.contenu; },
    setItem(_, valeur) { this.contenu = valeur; },
  };
}

test('garde le meilleur score de chaque département et renvoie le précédent', () => {
  const progression = creerProgression(fauxStockage());
  assert.equal(progression.enregistrerManche('classique', '29', 60), null);
  assert.equal(progression.enregistrerManche('classique', '29', 80), 60);
  assert.equal(progression.enregistrerManche('classique', '29', 40), 80);
  assert.deepEqual(progression.lire().classique.scores, { 29: 80 });
});

test('un score de 0 compte comme un département dessiné', () => {
  const progression = creerProgression(fauxStockage());
  progression.enregistrerManche('classique', '2A', 0);
  assert.deepEqual(progression.lire().classique.scores, { '2A': 0 });
});

test('garde le record, séparément pour chaque mode', () => {
  const progression = creerProgression(fauxStockage());
  assert.equal(progression.enregistrerPartie('facile', 400), null);
  assert.equal(progression.enregistrerPartie('facile', 300), 400);
  assert.equal(progression.lire().facile.record, 400);
  assert.equal(progression.lire().classique.record, null);
});

test('retrouve la progression à la visite suivante', () => {
  const stockage = fauxStockage();
  creerProgression(stockage).enregistrerManche('facile', '75', 50);
  const { facile, dernierMode } = creerProgression(stockage).lire();
  assert.deepEqual(facile.scores, { 75: 50 });
  assert.equal(dernierMode, 'facile');
});

test('ignore un contenu abîmé', () => {
  for (const contenu of ['{pas du json', '42', 'null', '{"classique":{"record":"x","scores":{"29":999,"35":70}}}']) {
    const { classique } = creerProgression(fauxStockage(contenu)).lire();
    assert.equal(classique.record, null);
    assert.equal(classique.scores[29], undefined);
  }
});

test('fonctionne en mémoire si le stockage est bloqué', () => {
  const bloque = {
    getItem() { throw new Error('bloqué'); },
    setItem() { throw new Error('bloqué'); },
  };
  for (const stockage of [null, bloque]) {
    const progression = creerProgression(stockage);
    progression.enregistrerManche('classique', '29', 60);
    assert.equal(progression.enregistrerManche('classique', '29', 70), 60);
  }
});

test('effacer remet tout à zéro', () => {
  const progression = creerProgression(fauxStockage());
  progression.enregistrerManche('classique', '29', 60);
  progression.enregistrerPartie('classique', 300);
  progression.effacer();
  assert.deepEqual(progression.lire().classique, { record: null, scores: {} });
});
