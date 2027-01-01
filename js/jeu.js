// Point d'entrée : déroulé d'une partie (accueil, manches, résultat final).
import { adoucir, animer } from './animation.js';
import { dessinerCarte, dessinerMiniCarte } from './carte.js';
import { numeroDuDefi, tempsRestant, texteAPartager, tirerDefi } from './defi.js';
import { creerZoneDessin } from './dessin.js';
import { cadrer, chargerDepartements } from './geo.js';
import { creerProgression, MODES } from './progression.js';
import { comparer, niveau, reechantillonner } from './score.js';

const NB_MANCHES = 5;
const DUREE_SILHOUETTE = 3; // mode facile, en secondes
const DUREE_SCORE = 1500;   // défilement du score, en millisecondes

const MESSAGES = {
  'vide': "Dessinez le contour d'un seul trait.",
  'en-cours': 'Relâchez pour fermer la forme.',
  'termine': 'Satisfait de votre tracé ?',
  'trop-petit': 'Trop petit : dessinez plus grand.',
};

// Appréciations, de la meilleure à la moins bonne : [score minimal, texte].
const VERDICTS = [
  [90, 'Bluffant !'],
  [75, 'Très bien vu !'],
  [60, 'Bel essai !'],
  [40, 'Ça se devine.'],
  [0, 'Pas facile, celui-là.'],
];
const VERDICTS_PARTIE = [
  [90, 'Cartographe hors pair'],
  [75, 'Sacrée mémoire !'],
  [60, 'Belle partie !'],
  [40, 'De bonnes bases'],
  [0, 'La prochaine sera la bonne'],
];

const $ = (id) => document.getElementById(id);
const ecrans = [$('accueil'), $('manche'), $('fin')];

let departements = [];
let carte = null;
let miniCarte = null; // situe le département après la validation
let modeCarte = null; // mode dont la carte montre les scores
let partie = null; // { mode, numero, tirage, resultats: [{ score, trace, modele, precedent }] }
let minuterie = null; // compte à rebours du mode facile
let arreterScore = () => {};
const progression = creerProgression();

const zone = creerZoneDessin($('dessin'), (etat) => {
  $('etat').textContent = MESSAGES[etat];
  $('recommencer').disabled = etat !== 'termine';
  $('valider').disabled = etat !== 'termine';
});

const choisirVerdict = (liste, score) => liste.find(([minimum]) => score >= minimum)[1];
// Le défi se joue sans aide : ses scores comptent sur la carte du mode classique.
const modeCompte = () => (partie.mode === 'facile' ? 'facile' : 'classique');
const totaliser = () => partie.resultats.reduce((somme, { score }) => somme + score, 0);

function afficherEcran(ecran) {
  for (const e of ecrans) e.hidden = e !== ecran;
  document.body.dataset.ecran = ecran.id; // la mise en page en dépend
  $('tableau').hidden = ecran !== $('manche');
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
  return partie.tirage[partie.resultats.length];
}

function commencerPartie(mode) {
  partie = { mode, tirage: tirer(departements, NB_MANCHES), resultats: [] };
  afficherEcran($('manche'));
  commencerManche();
}

// Commence le défi du jour, le reprend, ou montre son résultat s'il est fini.
function ouvrirDefi() {
  const numero = numeroDuDefi();
  const tirage = tirerDefi(departements, numero, NB_MANCHES);
  const resultats = progression.lireDefi(numero).resultats.map(({ score, trace }, i) => ({
    score,
    ...superposition(comparer(trace, tirage[i].contour)),
  }));
  partie = { mode: 'defi', numero, tirage, resultats };
  if (resultats.length === NB_MANCHES) {
    afficherFin();
  } else {
    afficherEcran($('manche'));
    commencerManche();
  }
}

// Place les deux contours comparés dans le même cadre.
function superposition(comparaison) {
  const [trace, modele] = cadrer([comparaison.trace, comparaison.modele]);
  return { trace, modele };
}

function commencerManche() {
  const { code, nom, contour } = departementEnCours();
  arreterScore();
  $('progression').textContent = `Département ${partie.resultats.length + 1} sur ${NB_MANCHES}`;
  $('numero').textContent = code;
  $('nom').textContent = nom;
  afficherTableau();
  afficherResultat(false);
  zone.recommencer();
  donnerFocus('nom');
  if (partie.mode === 'facile') montrerSilhouette(contour);
}

// Mode facile : silhouette et compte à rebours, le dessin étant bloqué.
function montrerSilhouette(contour) {
  let reste = DUREE_SILHOUETTE;
  zone.montrer(...cadrer([contour]));
  $('etat').textContent = 'Mémorisez la silhouette...';
  const compter = () => {
    $('compte').hidden = reste === 0;
    $('compte').textContent = reste;
    if (reste === 0) {
      zone.recommencer();
    } else {
      reste -= 1;
      minuterie = setTimeout(compter, 1000);
    }
  };
  compter();
}

// Pastilles de progression et total, en haut de l'écran.
function afficherTableau() {
  $('pastilles').replaceChildren(...partie.tirage.map((_, i) => {
    const pastille = document.createElement('li');
    const resultat = partie.resultats[i];
    if (resultat) {
      pastille.textContent = resultat.score;
      pastille.dataset.niveau = niveau(resultat.score);
    } else if (i === partie.resultats.length) {
      pastille.className = 'en-cours';
    }
    return pastille;
  }));
  $('points').textContent = totaliser();
}

// Bascule entre les éléments du dessin et ceux qui suivent la validation.
function afficherResultat(visible) {
  $('recommencer').hidden = visible;
  $('valider').hidden = visible;
  $('suivant').hidden = !visible;
  $('resultat').hidden = !visible;
  $('legende').hidden = !visible;
  $('mini-carte').toggleAttribute('hidden', !visible); // « hidden » n'existe pas en propriété sur un SVG
  // Le score animé est illisible pour un lecteur d'écran : ce texte le remplace.
  $('etat').classList.toggle('lecteur-ecran', visible);
}

function valider() {
  const dessin = reechantillonner(zone.lireContour());
  const comparaison = comparer(dessin, departementEnCours().contour);
  const { trace, modele } = superposition(comparaison);
  const { score } = comparaison;
  const verdict = choisirVerdict(VERDICTS, score);
  // Enregistré tout de suite : quitter la partie ne perd pas ce score.
  const precedent = progression.enregistrerManche(modeCompte(), departementEnCours().code, score);
  if (partie.mode === 'defi') {
    const arrondi = dessin.map((point) => point.map((v) => Math.round(v * 1000) / 1000));
    progression.enregistrerDefi(partie.numero, { score, trace: arrondi });
  }
  miniCarte.situer(departementEnCours().code);
  // Pas de gain affiché pour le défi : il serait incomplet après une reprise.
  const gain = partie.mode === 'defi' ? undefined : precedent;
  partie.resultats.push({ score, trace, modele, precedent: gain });

  zone.reveler(dessin, trace, modele);
  $('etat').textContent = `Score : ${score} / 100. ${verdict}`;
  $('verdict').textContent = verdict;
  $('resultat').dataset.niveau = niveau(score);
  arreterScore = animer(DUREE_SCORE, (t) => {
    const valeur = Math.round(score * adoucir(t));
    $('score').textContent = valeur;
    $('jauge').style.width = `${valeur}%`;
  });
  afficherTableau();
  $('suivant').textContent =
    partie.resultats.length < NB_MANCHES ? 'Département suivant' : 'Voir le résultat';
  afficherResultat(true);
  donnerFocus('suivant');
}

function continuer() {
  if (partie.resultats.length < NB_MANCHES) commencerManche();
  else afficherFin();
}

function titrePartie() {
  if (partie.mode === 'defi') return `Défi du jour n° ${partie.numero}`;
  return partie.mode === 'facile' ? 'Mode facile' : 'Mode classique';
}

function afficherFin() {
  const total = totaliser();
  arreterScore();
  zone.recommencer();
  $('titre-fin').textContent = choisirVerdict(VERDICTS_PARTIE, total / NB_MANCHES);
  $('total').textContent = total;
  $('mention').textContent = titrePartie();
  $('partager').textContent = 'Partager';
  $('rejouer').hidden = partie.mode === 'defi';
  $('partager').classList.toggle('principal', partie.mode === 'defi');
  if (partie.mode === 'defi') afficherSerie();
  else afficherRecord(total);
  $('details').replaceChildren(...partie.tirage.map(creerVignette));
  afficherEcran($('fin'));
  donnerFocus('titre-fin');
}

function afficherRecord(total) {
  const record = progression.enregistrerPartie(partie.mode, total);
  const battu = total > (record ?? 0);
  $('record').classList.toggle('nouveau', battu);
  $('record').textContent = battu ? 'Nouveau record !' : `Record : ${record ?? 0}`;
}

function afficherSerie() {
  const { serie } = progression.lireDefi(partie.numero);
  const jours = serie > 1 ? `${serie} jours de suite ! ` : '';
  $('record').classList.remove('nouveau');
  $('record').textContent = `${jours}Prochain défi dans ${tempsRestant()}`;
}

// Menu de partage sur téléphone, copie dans le presse-papiers ailleurs.
async function partager() {
  const titre = { defi: `défi n° ${partie.numero}`, facile: 'mode facile', classique: 'mode classique' }[partie.mode];
  const adresse = window.location.origin + window.location.pathname;
  const texte = texteAPartager(titre, partie.resultats.map(({ score }) => score), adresse);
  const tactile = window.matchMedia('(pointer: coarse)').matches;
  if (tactile && navigator.share) {
    try {
      await navigator.share({ text: texte });
      return;
    } catch (erreur) {
      if (erreur.name === 'AbortError') return; // partage annulé par le joueur
    }
  }
  try {
    await navigator.clipboard.writeText(texte);
    $('partager').textContent = 'Copié !';
  } catch {
    window.prompt('Copiez votre résultat :', texte);
  }
}

// Résumé d'une manche : les deux contours superposés, le nom et le score.
function creerVignette({ code, nom }, i) {
  const { score, trace, modele, precedent } = partie.resultats[i];
  const element = document.createElement('li');
  const chemin = (contour) =>
    `M${contour.map((p) => p.map((v) => (v * 100).toFixed(1)).join(' ')).join('L')}Z`;
  element.innerHTML = `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path class="modele" d="${chemin(modele)}"/>
      <path class="trace" d="${chemin(trace)}"/>
    </svg>
    <span class="plaque"></span>
    <span class="nom"></span>
    <span class="gain"></span>
    <strong></strong>`;
  element.querySelector('.plaque').textContent = code;
  element.querySelector('.nom').textContent = nom;
  if (precedent === null) element.querySelector('.gain').textContent = 'Nouveau';
  else if (score > precedent) element.querySelector('.gain').textContent = `+${score - precedent}`;
  element.querySelector('strong').textContent = score;
  element.querySelector('strong').dataset.niveau = niveau(score);
  return element;
}

// Accueil : records, carte coloriée et avancement du mode choisi.
function afficherProgression(mode) {
  const donnees = progression.lire();
  modeCarte = mode ?? donnees.dernierMode;
  for (const m of MODES) {
    const { record } = donnees[m];
    $(`record-${m}`).hidden = record === null;
    $(`record-${m}`).querySelector('b').textContent = record;
    $(`carte-${m}`).setAttribute('aria-pressed', m === modeCarte);
  }
  const { scores } = donnees[modeCarte];
  const niveaux = Object.values(scores).map(niveau);
  const commencee = MODES.some((m) => Object.keys(donnees[m].scores).length > 0);
  $('progres').hidden = !commencee;
  $('regle').hidden = commencee; // le joueur connaît déjà les règles
  $('dessines').textContent = niveaux.length;
  for (const segment of $('avancement').children) {
    const nombre = niveaux.filter((n) => n === segment.dataset.niveau).length;
    segment.style.width = `${(100 * nombre) / departements.length}%`;
  }
  carte?.colorier(scores, commencee);
  afficherDefi();
}

// Bouton du défi : à jouer, à reprendre ou terminé.
function afficherDefi() {
  const numero = numeroDuDefi();
  const { resultats, serie } = progression.lireDefi(numero);
  const fini = resultats.length === NB_MANCHES;
  const total = resultats.reduce((somme, { score }) => somme + score, 0);
  let texte = 'Les mêmes 5 départements pour tous';
  if (fini) texte = `Prochain dans ${tempsRestant()}`;
  else if (resultats.length > 0) texte = `À reprendre : ${resultats.length} sur ${NB_MANCHES}`;
  else if (serie > 0) texte = `Série en cours : ${serie} jour${serie > 1 ? 's' : ''}`;
  $('defi-texte').textContent = texte;
  $('defi-etiquette').textContent = fini ? 'Score' : 'Défi';
  $('defi-valeur').textContent = fini ? total : `n° ${numero}`;
}

function revenirAccueil() {
  clearTimeout(minuterie);
  arreterScore();
  $('compte').hidden = true;
  zone.recommencer();
  afficherProgression();
  afficherEcran($('accueil'));
  donnerFocus('jouer-defi');
}

$('jouer-defi').addEventListener('click', ouvrirDefi);
$('jouer').addEventListener('click', () => commencerPartie('classique'));
$('jouer-facile').addEventListener('click', () => commencerPartie('facile'));
$('recommencer').addEventListener('click', () => {
  zone.recommencer();
  donnerFocus('nom');
});
$('valider').addEventListener('click', valider);
$('suivant').addEventListener('click', continuer);
$('quitter').addEventListener('click', () => {
  // Le défi se reprend où on l'a laissé : rien à confirmer.
  const perdue = partie.mode !== 'defi' && partie.resultats.length > 0;
  if (!perdue || window.confirm('Quitter la partie en cours ?')) revenirAccueil();
});
$('rejouer').addEventListener('click', () => commencerPartie(partie.mode));
$('partager').addEventListener('click', partager);
$('accueil-retour').addEventListener('click', revenirAccueil);
for (const mode of MODES) {
  $(`carte-${mode}`).addEventListener('click', () => afficherProgression(mode));
}
$('effacer').addEventListener('click', () => {
  if (!window.confirm('Effacer vos records, votre carte et votre série de défis ?')) return;
  progression.effacer();
  afficherProgression();
  donnerFocus('jouer-defi');
});

// Page laissée ouverte : le défi et le temps restant doivent suivre l'heure.
function actualiser() {
  if (document.hidden || departements.length === 0) return;
  if (!$('accueil').hidden) afficherDefi();
  if (!$('fin').hidden && partie.mode === 'defi') afficherSerie();
}
setInterval(actualiser, 30000);
document.addEventListener('visibilitychange', actualiser);

try {
  departements = await chargerDepartements();
  $('jouer-defi').disabled = false;
  $('jouer').disabled = false;
  $('jouer-facile').disabled = false;
  $('chargement').textContent = '';
  miniCarte = dessinerMiniCarte($('mini-carte'), departements);
  carte = dessinerCarte($('carte'), departements);
  afficherProgression();
} catch (erreur) {
  console.error(erreur);
  if (departements.length === 0) {
    $('chargement').textContent = 'Impossible de charger les départements. Rechargez la page.';
  }
}
