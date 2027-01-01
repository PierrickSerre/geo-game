import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { anneauPrincipal } from '../js/geo.js';
import { chemin, chercher, creerCourse, texteTrajets, trouverVoisins } from '../js/trajet.js';

const geojson = JSON.parse(readFileSync(new URL('../data/departements.geojson', import.meta.url)));
const departements = geojson.features
  .map(({ properties: { code, nom }, geometry }) => ({ code, nom, anneau: anneauPrincipal(geometry) }))
  .sort((a, b) => (a.code < b.code ? -1 : 1));
const voisins = trouverVoisins(departements);

// Hasard reproductible.
function suite(graine) {
  let x = graine;
  return () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
}

test('les voisins sont ceux de la vraie carte', () => {
  const de = (code) => [...voisins.get(code)].sort().join(' ');
  assert.equal(de('29'), '22 56');
  assert.equal(de('13'), '30 83 84');
  assert.equal(de('75'), '92 93 94');
  assert.equal(de('63'), '03 15 19 23 42 43');
  assert.equal(de('2A'), '2B');
  for (const [code, liste] of voisins) for (const v of liste) assert.ok(voisins.get(v).has(code));
});

test('le chemin est le plus court, et la Corse est isolée', () => {
  assert.deepEqual(chemin(voisins, '29', '35').length, 3);
  assert.deepEqual(chemin(voisins, '06', '13'), ['06', '83', '13']);
  assert.equal(chemin(voisins, '83', '2A'), null);
  // Un département déjà nommé est préféré.
  assert.deepEqual(chemin(voisins, '29', '35', new Set(['56'])), ['29', '56', '35']);
  assert.deepEqual(chemin(voisins, '29', '35', new Set(['22'])), ['29', '22', '35']);
});

test('un trajet parfait rend un essai, et les trajets rallongent', () => {
  for (let graine = 1; graine <= 5; graine++) {
    const course = creerCourse(departements, suite(graine));
    for (let n = 0; n < 16; n++) {
      assert.equal(course.minimum, Math.min(2 + Math.floor(n / 2), 8));
      assert.equal(course.essais, 4 + n + course.minimum);
      for (const code of course.manquants()) assert.equal(course.nommer(code), 'bon');
      assert.ok(course.relie && course.parfait() && !course.perdu);
      assert.equal(course.essais, 5 + n);
      assert.equal(course.reussis, n + 1);
      course.suivant();
    }
  }
});

test('les essais non comptés et les mauvais essais', () => {
  const course = creerCourse(departements, suite(3));
  const { essais } = course;
  assert.equal(course.nommer(course.depart), 'deja');
  assert.equal(course.nommer('2A'), 'isole');
  assert.equal(course.essais, essais);
  const utile = new Set(course.itineraire());
  for (const { code } of departements) {
    if (course.perdu) break;
    const ecart = chemin(voisins, course.depart, code)?.length ?? 0;
    if (!utile.has(code) && ecart > 7) assert.equal(course.nommer(code), 'loin');
  }
  assert.ok(course.perdu && !course.relie);
  assert.equal(course.essais, 0);
  assert.equal(course.reussis, 0);
  assert.equal(course.manquants().length, course.minimum);
});

test("l'aide coûte deux essais et empêche le trajet parfait", () => {
  const course = creerCourse(departements, suite(8));
  const { essais } = course;
  while (course.peutAider() && !course.relie) course.aider();
  assert.ok(course.relie);
  assert.equal(course.essais, essais - 2 * course.minimum);
  assert.ok(!course.parfait() && !course.peutAider());
});

test('la recherche accepte accents, tirets, numéros et noms partiels', () => {
  const exact = (saisie) => chercher(departements, saisie).exact?.code ?? null;
  const noms = (saisie) => chercher(departements, saisie).propositions.map((d) => d.nom);
  assert.equal(exact('cote dor'), '21');
  assert.equal(exact("Côte-d'Or"), '21');
  assert.equal(exact('LOIRE'), '42'); // et non Loire-Atlantique
  assert.equal(exact('belfort'), '90');
  assert.equal(exact('2a'), '2A');
  assert.equal(exact('35'), '35');
  assert.equal(exact('haute'), null);
  assert.equal(exact('xyz'), null);
  assert.equal(exact('  '), null);
  assert.equal(noms('loire')[0], 'Loire');
  assert.equal(noms('savoie')[0], 'Savoie');
  assert.ok(noms('sav').includes('Haute-Savoie'));
  for (const { code, nom } of departements) {
    assert.equal(exact(nom), code);
    assert.equal(exact(code), code);
  }
});

test('le texte à partager accorde le nombre', () => {
  assert.match(texteTrajets(1, 'URL'), /1 trajet d'affilée/);
  assert.match(texteTrajets(4, 'URL'), /4 trajets d'affilée.*\nURL$/);
});
