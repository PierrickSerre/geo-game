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

const manche = (score) => ({ score, trace: [[0, 0], [1, 0], [1, 1]] });
const jouerDefi = (progression, numero) => {
  for (let i = 0; i < 5; i++) progression.enregistrerDefi(numero, manche(50));
};

test('un défi commencé se retrouve, et s\'efface le lendemain', () => {
  const stockage = fauxStockage();
  creerProgression(stockage).enregistrerDefi(3, manche(70));
  assert.deepEqual(creerProgression(stockage).lireDefi(3).resultats, [manche(70)]);
  assert.deepEqual(creerProgression(stockage).lireDefi(4).resultats, []);
});

test('un défi terminé ne se rejoue pas', () => {
  const progression = creerProgression(fauxStockage());
  jouerDefi(progression, 3);
  progression.enregistrerDefi(3, manche(100));
  assert.equal(progression.lireDefi(3).resultats.length, 5);
  assert.equal(progression.lireDefi(3).serie, 1);
});

test('la série compte les jours consécutifs et repart à 1 après un oubli', () => {
  const progression = creerProgression(fauxStockage());
  jouerDefi(progression, 3);
  jouerDefi(progression, 4);
  assert.equal(progression.lireDefi(4).serie, 2);
  assert.equal(progression.lireDefi(5).serie, 2); // pas encore perdue
  assert.equal(progression.lireDefi(6).serie, 0);
  jouerDefi(progression, 6);
  assert.equal(progression.lireDefi(6).serie, 1);
});

test('un défi abîmé est ignoré', () => {
  const contenu = JSON.stringify({ defi: { numero: 3, resultats: [{ score: 50, trace: 'x' }], serie: 'y' } });
  assert.deepEqual(creerProgression(fauxStockage(contenu)).lireDefi(3), { resultats: [], serie: 0 });
});

test('le record de trajets ne descend jamais, et se retrouve', () => {
  const stockage = fauxStockage();
  creerProgression(stockage).enregistrerTrajets(4);
  creerProgression(stockage).enregistrerTrajets(2);
  assert.equal(creerProgression(stockage).lire().trajets, 4);
  assert.equal(creerProgression(fauxStockage('{"trajets":"x"}')).lire().trajets, 0);
});
