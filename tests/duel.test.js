import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  creerMemoireDuels, decoderDuel, encoderDuel, nettoyerPseudo, texteDefi, texteResultat,
} from '../js/duel.js';
import { anneauPrincipal, projeter } from '../js/geo.js';
import { comparer } from '../js/score.js';

const donnees = new URL('../data/departements.geojson', import.meta.url);
const departements = JSON.parse(readFileSync(donnees)).features
  .map(({ properties, geometry }) => ({ code: properties.code, contour: projeter(anneauPrincipal(geometry)) }))
  .sort((a, b) => (a.code < b.code ? -1 : 1));
const codes = departements.map((d) => d.code);
const tirage = ['29', '2A', '75', '01', '95'];
const contour = (code) => departements.find((d) => d.code === code).contour;
const joueur = (pseudo, scores) => ({
  pseudo,
  manches: scores.map((score, i) => ({ score, trace: contour(tirage[i]) })),
});
const lea = joueur('Léa 🎨', [100, 0, 50, 75, 44]);
const tom = joueur('Tom', [60, 60, 60, 60, 60]);

test('un duel encodé puis décodé garde départements, pseudos et scores', () => {
  for (const joueurs of [[lea], [lea, tom]]) {
    const duel = decoderDuel(encoderDuel({ tirage, joueurs }, codes), codes);
    assert.deepEqual(duel.tirage, tirage);
    assert.deepEqual(duel.joueurs.map((j) => j.pseudo), joueurs.map((j) => j.pseudo));
    assert.deepEqual(
      duel.joueurs.map((j) => j.manches.map((m) => m.score)),
      joueurs.map((j) => j.manches.map((m) => m.score)),
    );
  }
});

test('les dessins restent fidèles', () => {
  const { joueurs: [copie] } = decoderDuel(encoderDuel({ tirage, joueurs: [lea] }, codes), codes);
  copie.manches.forEach(({ trace }, i) => {
    assert.ok(comparer(trace, contour(tirage[i])).ecart < 0.05);
  });
});

test('le lien tient dans un message et une adresse', () => {
  const lien = encoderDuel({ tirage, joueurs: [lea, tom] }, codes);
  assert.ok(lien.length < 1500);
  assert.match(lien, /^[\w-]+$/);
});

test('un lien coupé, modifié ou inventé est refusé', () => {
  const lien = encoderDuel({ tirage, joueurs: [lea] }, codes);
  for (let n = 0; n < lien.length; n += 7) assert.equal(decoderDuel(lien.slice(0, n), codes), null);
  for (let n = 0; n < lien.length - 2; n += 11) {
    const autre = lien[n] === 'A' ? 'B' : 'A';
    assert.equal(decoderDuel(lien.slice(0, n) + autre + lien.slice(n + 1), codes), null);
  }
  for (const faux of ['', 'abc', '%%%', 'é', 'A'.repeat(700)]) assert.equal(decoderDuel(faux, codes), null);
});

test('le pseudo est nettoyé', () => {
  assert.equal(nettoyerPseudo('  Jean \n\u0000 Paul '), 'Jean Paul');
  assert.equal(nettoyerPseudo('abcdefghijklmnop'), 'abcdefghijkl');
  assert.equal(nettoyerPseudo('\u200b  '), '');
});

test('les messages partagés', () => {
  assert.match(texteDefi(tom, 'https://x.fr/#d'), /300\/500[^]*https:\/\/x\.fr\/#d$/);
  assert.equal(texteResultat([lea, tom], 'URL'), 'Duel Geografix\n🟨🟨🟨🟨🟨 300 Tom\n🟩🟥🟨🟩🟥 269 Léa 🎨\nURL');
});

test('mémoire : pseudo et duels déjà joués', () => {
  const stockage = { contenu: null, getItem() { return this.contenu; }, setItem(_, v) { this.contenu = v; } };
  const lien = (i) => `${'x'.repeat(40)}${i}`;
  creerMemoireDuels(stockage).retenirPseudo('Tom');
  for (let i = 10; i < 35; i++) creerMemoireDuels(stockage).retenirResultat(lien(i), `resultat${i}`);
  const memoire = creerMemoireDuels(stockage);
  assert.equal(memoire.lirePseudo(), 'Tom');
  assert.equal(memoire.lireResultat(lien(34)), 'resultat34');
  assert.equal(memoire.lireResultat(lien(10)), null); // seuls les 20 derniers
  stockage.contenu = '{cassé';
  assert.equal(creerMemoireDuels(stockage).lirePseudo(), '');
});
