// Point d'entrée : déroulé d'une partie (accueil, manches, résultat final).
import { dessinerCarte } from './carte.js';
import { creerZoneDessin } from './dessin.js';
import { cadrer, chargerDepartements } from './geo.js';
import { comparer } from './score.js';

const NB_MANCHES = 5;
const DUREE_SILHOUETTE = 3000; // mode facile, en millisecondes

const MESSAGES = {
  'vide': "Dessinez le contour d'un seul trait.",
  'en-cours': 'Relâchez pour fermer la forme.',
  'termine': 'Forme fermée.',
  'trop-petit': 'Tracé trop petit : dessinez plus grand.',
};

const $ = (id) => document.getElementById(id);
const ecrans = [$('accueil'), $('manche'), $('fin')];

let departements = [];
let partie = null; // { facile, tirage, scores }

const zone = creerZoneDessin($('dessin'), (etat) => {
  $('etat').textContent = MESSAGES[etat];
  $('recommencer').disabled = etat !== 'termine';
  $('valider').disabled = etat !== 'termine';
});

function afficherEcran(ecran) {
  for (const e of ecrans) e.hidden = e !== ecran;
  document.body.dataset.ecran = ecran.id; // la mise en page en dépend
  window.scrollTo(0, 0);
}

// Place le focus sans faire défiler la page : l'élément actif vient souvent
// d'être masqué, ce qui perdrait les utilisateurs du clavier ou d'un lecteur d'écran.
function donnerFocus(id) {
  $(id).focus({ preventScroll: true });
}

// Tirage sans doublon (mélange de Fisher-Yates, arrêté après n éléments).
function tirer(liste, n) {
  const copie = [...liste];
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(Math.random() * (copie.length - i));
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie.slice(0, n);
}

function departementEnCours() {
  return partie.tirage[partie.scores.length];
}

function commencerPartie() {
  partie = {
    facile: $('mode-facile').checked,
    tirage: tirer(departements, NB_MANCHES),
    scores: [],
  };
  afficherEcran($('manche'));
  commencerManche();
}

function commencerManche() {
  const { code, nom, contour } = departementEnCours();
  $('progression').textContent = `Département ${partie.scores.length + 1} sur ${NB_MANCHES}`;
  $('nom').textContent = `${nom} (${code})`;
  afficherResultat(false);
  zone.recommencer();
  donnerFocus('nom');

  if (partie.facile) {
    zone.montrer(...cadrer([contour])); // le dessin est bloqué pendant ce temps
    $('etat').textContent = 'Mémorisez la silhouette...';
    setTimeout(zone.recommencer, DUREE_SILHOUETTE);
  }
}

// Bascule entre les boutons de dessin et ceux qui suivent la validation.
function afficherResultat(visible) {
  $('recommencer').hidden = visible;
  $('valider').hidden = visible;
  $('suivant').hidden = !visible;
  $('legende').hidden = !visible;
}

function valider() {
  const { score, trace, modele } = comparer(zone.lireContour(), departementEnCours().contour);
  partie.scores.push(score);
  zone.superposer(...cadrer([trace, modele]));
  $('etat').textContent = `Score : ${score} / 100`;
  $('suivant').textContent =
    partie.scores.length < NB_MANCHES ? 'Département suivant' : 'Voir le résultat';
  afficherResultat(true);
  donnerFocus('suivant');
}

function continuer() {
  if (partie.scores.length < NB_MANCHES) commencerManche();
  else terminerPartie();
}

function terminerPartie() {
  const total = partie.scores.reduce((somme, score) => somme + score, 0);
  $('total').textContent = `${total} / ${NB_MANCHES * 100}`;
  $('mention-facile').hidden = !partie.facile;
  $('details').replaceChildren(...partie.tirage.map(({ code, nom }, i) => {
    const ligne = document.createElement('li');
    const score = document.createElement('strong');
    score.textContent = partie.scores[i];
    ligne.append(`${nom} (${code})`, score);
    return ligne;
  }));
  afficherEcran($('fin'));
  donnerFocus('titre-fin');
}

$('commencer').addEventListener('click', commencerPartie);
$('recommencer').addEventListener('click', () => {
  zone.recommencer();
  donnerFocus('nom');
});
$('valider').addEventListener('click', valider);
$('suivant').addEventListener('click', continuer);
$('rejouer').addEventListener('click', () => {
  afficherEcran($('accueil'));
  donnerFocus('commencer');
});

try {
  departements = await chargerDepartements();
  dessinerCarte($('carte'), departements);
  $('commencer').disabled = false;
  $('chargement').textContent = '';
} catch (erreur) {
  console.error(erreur);
  $('chargement').textContent = 'Impossible de charger les départements. Rechargez la page.';
}
