// Point d'entrée : déroulé d'une partie (accueil, manches, résultat final).
import { adoucir, animer } from './animation.js';
import { dessinerCarte, dessinerMiniCarte } from './carte.js';
import { numeroDuDefi, tempsRestant, texteAPartager, tirerDefi } from './defi.js';
import { creerZoneDessin } from './dessin.js';
import {
  creerMemoireDuels, decoderDuel, encoderDuel, nettoyerPseudo, texteDefi, texteResultat, totalDuel,
} from './duel.js';
import { creerEcranTrajet } from './ecran-trajet.js';
import { cadrer, chargerDepartements } from './geo.js';
import { envoyer } from './partage.js';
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
const ecrans = [$('accueil'), $('duel'), $('manche'), $('trajet'), $('fin')];

let departements = [];
let carte = null;
let miniCarte = null; // situe le département après la validation
let modeCarte = null; // mode dont la carte montre les scores
// { mode, tirage, resultats: [{ score, dessin, trace, modele, precedent, adverse }] }, avec en plus :
// - pour le défi : numero
// - pour un duel : pseudo, adversaire (null tant qu'il n'a pas joué), lien reçu
let partie = null;
let duelRecu = null; // { lien, tirage, joueurs } en attente du pseudo
let minuterie = null; // compte à rebours du mode facile
let arreterScore = () => {};
let trajet = null; // écran du mode trajet
const progression = creerProgression();
const duels = creerMemoireDuels();

const zone = creerZoneDessin($('dessin'), (etat) => {
  $('etat').textContent = MESSAGES[etat];
  $('recommencer').disabled = etat !== 'termine';
  $('valider').disabled = etat !== 'termine';
});

const choisirVerdict = (liste, score) => liste.find(([minimum]) => score >= minimum)[1];
// Défi et duel se jouent sans aide : leurs scores comptent sur la carte du mode classique.
const modeCompte = () => (partie.mode === 'facile' ? 'facile' : 'classique');
const totaliser = () => partie.resultats.reduce((somme, { score }) => somme + score, 0);

function afficherEcran(ecran) {
  for (const e of ecrans) e.hidden = e !== ecran;
  document.body.dataset.ecran = ecran.id; // la mise en page en dépend
  $('tableau').hidden = ![$('manche'), $('trajet')].includes(ecran);
  $('pastilles').hidden = ecran !== $('manche');
  $('unite').hidden = false;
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

// Place les contours comparés dans le même cadre, avec le dessin de
// l'adversaire s'il y en a un : adverse = { score, trace }.
function superposition(comparaison, mancheAdverse, contour) {
  const contours = [comparaison.trace, comparaison.modele];
  if (mancheAdverse) contours.push(comparer(mancheAdverse.trace, contour).trace);
  const [trace, modele, traceAdverse] = cadrer(contours);
  const adverse = mancheAdverse && { score: mancheAdverse.score, trace: traceAdverse };
  return { trace, modele, adverse };
}

// --- Duel par lien ---

const codes = () => departements.map(({ code }) => code);
const adresseDuJeu = () => window.location.origin + window.location.pathname;
const adresseDuel = (lien) => `${adresseDuJeu()}#duel=${lien}`;
const departementsDe = (tirage) => tirage.map((code) => departements.find((d) => d.code === code));

// Retire de l'adresse le duel ouvert, pour que recharger n'y revienne pas.
function viderAdresse() {
  if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
}

// Demande le pseudo, pour lancer un duel ou relever celui qu'on a reçu.
function demanderPseudo(recu = null) {
  duelRecu = recu;
  if (!recu) viderAdresse();
  const adversaire = recu?.joueurs[0].pseudo;
  $('duel-titre').textContent = recu ? `${adversaire} vous défie !` : 'Défiez un ami';
  $('duel-texte').textContent = recu
    ? 'Dessinez les mêmes 5 départements. Après chaque dessin, vous verrez le sien. Le meilleur total gagne.'
    : 'Dessinez 5 départements, puis envoyez le lien : votre ami jouera les mêmes. Le meilleur total gagne.';
  $('duel-jouer').textContent = recu ? 'Relever le défi' : 'Commencer';
  $('pseudo').value = duels.lirePseudo();
  afficherEcran($('duel'));
  donnerFocus('duel-titre');
}

function commencerDuel(pseudo) {
  duels.retenirPseudo(pseudo);
  partie = {
    mode: 'duel',
    pseudo,
    lien: duelRecu?.lien ?? null,
    adversaire: duelRecu?.joueurs[0] ?? null,
    tirage: duelRecu ? departementsDe(duelRecu.tirage) : tirer(departements, NB_MANCHES),
    resultats: [],
  };
  afficherEcran($('manche'));
  commencerManche();
}

// Lit l'adresse : duel à relever, duel terminé, ou rien.
function ouvrirLien() {
  const lien = new URLSearchParams(window.location.hash.slice(1)).get('duel');
  if (lien === null) return;
  // Un duel déjà joué sur cet appareil montre son résultat.
  const duel = decoderDuel(duels.lireResultat(lien) ?? lien, codes());
  quitterPartie();
  if (!duel) {
    revenirAccueil();
    $('chargement').textContent = 'Ce lien de duel est incomplet. Demandez à votre ami de vous le renvoyer.';
  } else if (duel.joueurs.length === 1) {
    demanderPseudo({ lien, ...duel });
  } else {
    montrerDuel(duel);
  }
}

// Duel terminé, reconstruit depuis un lien.
function montrerDuel({ tirage, joueurs: [adversaire, joueur] }) {
  const choisis = departementsDe(tirage);
  partie = {
    mode: 'duel',
    consultation: true,
    pseudo: joueur.pseudo,
    adversaire,
    tirage: choisis,
    resultats: joueur.manches.map(({ score, trace }, i) => ({
      score,
      dessin: trace,
      ...superposition(comparer(trace, choisis[i].contour), adversaire.manches[i], choisis[i].contour),
    })),
  };
  afficherFin();
}

const moi = () => ({
  pseudo: partie.pseudo,
  manches: partie.resultats.map(({ score, dessin }) => ({ score, trace: dessin })),
});

function lienDuDuel() {
  const joueurs = partie.adversaire ? [partie.adversaire, moi()] : [moi()];
  return encoderDuel({ tirage: partie.tirage.map(({ code }) => code), joueurs }, codes());
}

function verdictDuel(score, scoreAdverse) {
  if (score === scoreAdverse) return `Égalité, ${score} partout`;
  return `${score > scoreAdverse ? 'Gagné' : 'Perdu'}, ${score} à ${scoreAdverse}`;
}

// Fin d'un duel : en attente de l'adversaire, ou tableau des deux joueurs.
function afficherFinDuel() {
  const { adversaire, consultation, pseudo } = partie;
  const total = totaliser();
  $('mention').textContent = 'Duel';
  if (!adversaire) {
    $('titre-fin').textContent = 'À votre ami de jouer !';
    $('record').textContent = 'Envoyez-lui le lien : il dessinera les mêmes départements, puis vous renverra le résultat.';
    $('partager').textContent = 'Envoyer le duel';
    return;
  }
  const totalAdverse = totalDuel(adversaire);
  const gagnant = total > totalAdverse ? pseudo : adversaire.pseudo;
  let titre = `${gagnant} l'emporte !`;
  if (!consultation) titre = total > totalAdverse ? 'Victoire !' : 'Défaite...';
  if (total === totalAdverse) titre = 'Égalité parfaite !';
  $('titre-fin').textContent = titre;
  const scores = [[pseudo, total, totalAdverse], [adversaire.pseudo, totalAdverse, total]];
  $('score-duel').replaceChildren(...scores.map(([nom, points, autre]) => {
    const element = document.createElement('li');
    const valeur = document.createElement('strong');
    const etiquette = document.createElement('span');
    valeur.textContent = points;
    etiquette.textContent = nom;
    element.classList.toggle('gagnant', points > autre);
    element.append(etiquette, valeur);
    return element;
  }));
  $('record').textContent = consultation ? '' : `Renvoyez le résultat à ${adversaire.pseudo} !`;
  $('partager').textContent = consultation ? 'Partager' : 'Envoyer le résultat';
  if (!consultation) {
    const resultat = lienDuDuel();
    duels.retenirResultat(partie.lien, resultat);
    window.history.replaceState(null, '', adresseDuel(resultat)); // recharger montre le résultat
  }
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
  const jouees = partie.adversaire?.manches.slice(0, partie.resultats.length);
  $('points').textContent = jouees ? `${totaliser()} à ${totalDuel({ manches: jouees })}` : totaliser();
  $('unite').textContent = ' pts';
  $('unite').hidden = Boolean(jouees);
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
  const { contour } = departementEnCours();
  const comparaison = comparer(dessin, contour);
  const mancheAdverse = partie.adversaire?.manches[partie.resultats.length];
  const { trace, modele, adverse } = superposition(comparaison, mancheAdverse, contour);
  const { score } = comparaison;
  const verdict = adverse ? verdictDuel(score, adverse.score) : choisirVerdict(VERDICTS, score);
  // Enregistré tout de suite : quitter la partie ne perd pas ce score.
  const precedent = progression.enregistrerManche(modeCompte(), departementEnCours().code, score);
  if (partie.mode === 'defi') {
    const arrondi = dessin.map((point) => point.map((v) => Math.round(v * 1000) / 1000));
    progression.enregistrerDefi(partie.numero, { score, trace: arrondi });
  }
  miniCarte.situer(departementEnCours().code);
  // Pas de gain affiché pour le défi (incomplet après une reprise) ni en duel.
  const gain = ['defi', 'duel'].includes(partie.mode) ? undefined : precedent;
  partie.resultats.push({ score, dessin, trace, modele, adverse, precedent: gain });

  $('legende-trace').textContent = adverse ? 'Vous' : 'Votre tracé'; // trois légendes : moins de place
  $('legende-adverse').hidden = !adverse;
  $('legende-adverse').textContent = partie.adversaire?.pseudo ?? '';
  zone.reveler(dessin, trace, modele, adverse?.trace);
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
  $('record').classList.remove('nouveau');
  if (partie.mode === 'defi') afficherSerie();
  else if (partie.mode === 'duel') afficherFinDuel();
  else afficherRecord(total);

  const duel = partie.mode === 'duel';
  const aEnvoyer = duel && !partie.consultation;
  $('bloc-total').hidden = duel && Boolean(partie.adversaire);
  $('score-duel').hidden = !$('bloc-total').hidden;
  $('rejouer').textContent = duel ? 'Revanche' : 'Rejouer';
  $('rejouer').hidden = partie.mode === 'defi' || (duel && !partie.adversaire);
  // Le bouton jaune est celui qu'on attend : partager un défi ou un duel, sinon rejouer.
  const partageDAbord = partie.mode === 'defi' || aEnvoyer;
  $('partager').classList.toggle('principal', partageDAbord);
  $('partager').classList.toggle('large', aEnvoyer);
  $('rejouer').classList.toggle('principal', !partageDAbord);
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
  $('record').textContent = `${jours}Prochain défi dans ${tempsRestant()}`;
}

function texteDuPartage() {
  if (partie.mode === 'duel') {
    const adresse = adresseDuel(lienDuDuel());
    return partie.adversaire ? texteResultat([partie.adversaire, moi()], adresse) : texteDefi(moi(), adresse);
  }
  const titre = { defi: `défi n° ${partie.numero}`, facile: 'mode facile', classique: 'mode classique' }[partie.mode];
  return texteAPartager(titre, partie.resultats.map(({ score }) => score), adresseDuJeu());
}

async function partager() {
  const partagee = partie; // le joueur peut changer d'écran pendant le partage
  const duel = partie.mode === 'duel';
  // Duel copié : le lien seul, qui doit s'ouvrir une fois collé dans la barre d'adresse.
  const resultat = await envoyer(texteDuPartage(), duel
    ? { copie: adresseDuel(lienDuDuel()), question: 'Copiez ce lien :' } : {});
  if (resultat) partagee.envoyee = true;
  if (resultat === 'copie') $('partager').textContent = duel ? 'Lien copié, envoyez-le !' : 'Copié !';
}

// Résumé d'une manche : les deux contours superposés, le nom et le score.
function creerVignette({ code, nom }, i) {
  const { score, trace, modele, precedent, adverse } = partie.resultats[i];
  const element = document.createElement('li');
  const chemin = (contour) =>
    `M${contour.map((p) => p.map((v) => (v * 100).toFixed(1)).join(' ')).join('L')}Z`;
  element.innerHTML = `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path class="modele" d="${chemin(modele)}"/>
      ${adverse ? `<path class="adverse" d="${chemin(adverse.trace)}"/>` : ''}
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
  if (adverse) {
    const scoreAdverse = document.createElement('strong');
    scoreAdverse.className = 'contre';
    scoreAdverse.textContent = adverse.score;
    scoreAdverse.dataset.niveau = niveau(adverse.score);
    element.append(scoreAdverse);
    element.querySelector('strong').classList.toggle('perdant', score < adverse.score);
    scoreAdverse.classList.toggle('perdant', adverse.score < score);
    const gagnant = score > adverse.score ? partie.pseudo : partie.adversaire.pseudo;
    element.querySelector('.gain').textContent = score === adverse.score ? 'Égalité' : gagnant;
  }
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
  $('record-trajet').hidden = donnees.trajets === 0;
  $('record-trajet').querySelector('b').textContent = donnees.trajets;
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

function quitterPartie() {
  clearTimeout(minuterie);
  arreterScore();
  $('compte').hidden = true;
  zone.recommencer();
}

function revenirAccueil() {
  quitterPartie();
  viderAdresse();
  $('chargement').textContent = '';
  afficherProgression();
  afficherEcran($('accueil'));
  donnerFocus('jouer-defi');
}

$('jouer-defi').addEventListener('click', ouvrirDefi);
$('jouer').addEventListener('click', () => commencerPartie('classique'));
$('jouer-facile').addEventListener('click', () => commencerPartie('facile'));
$('jouer-trajet').addEventListener('click', () => trajet.commencer());
$('jouer-duel').addEventListener('click', () => demanderPseudo());
$('formulaire-duel').addEventListener('submit', (e) => {
  e.preventDefault();
  const pseudo = nettoyerPseudo($('pseudo').value);
  $('pseudo').value = pseudo;
  if (pseudo) commencerDuel(pseudo);
  else $('formulaire-duel').reportValidity();
});
$('duel-annuler').addEventListener('click', revenirAccueil);
$('recommencer').addEventListener('click', () => {
  zone.recommencer();
  donnerFocus('nom');
});
$('valider').addEventListener('click', valider);
$('suivant').addEventListener('click', continuer);
$('quitter').addEventListener('click', () => {
  // Le défi se reprend où on l'a laissé : rien à confirmer.
  const perdue = $('manche').hidden
    ? trajet.enCours()
    : partie.mode !== 'defi' && partie.resultats.length > 0;
  if (!perdue || window.confirm('Quitter la partie en cours ?')) revenirAccueil();
});
$('rejouer').addEventListener('click', () => {
  if (partie.mode === 'duel') demanderPseudo();
  else commencerPartie(partie.mode);
});
$('partager').addEventListener('click', partager);
$('trajet-accueil').addEventListener('click', revenirAccueil);
$('accueil-retour').addEventListener('click', () => {
  const lienPerdu = partie.mode === 'duel' && !partie.adversaire && !partie.envoyee;
  if (!lienPerdu || window.confirm("Vous n'avez pas envoyé le lien : ce duel sera perdu. Quitter ?")) revenirAccueil();
});
window.addEventListener('hashchange', ouvrirLien); // lien ouvert dans un onglet où le jeu tourne déjà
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
  trajet = creerEcranTrajet({
    departements,
    afficherEcran,
    adresse: adresseDuJeu,
    lireRecord: () => progression.lire().trajets,
    retenirRecord: progression.enregistrerTrajets,
  });
  $('jouer-trajet').disabled = false;
  $('jouer-duel').disabled = false;
  $('jouer').disabled = false;
  $('jouer-facile').disabled = false;
  $('chargement').textContent = '';
  miniCarte = dessinerMiniCarte($('mini-carte'), departements);
  carte = dessinerCarte($('carte'), departements);
  afficherProgression();
  ouvrirLien();
} catch (erreur) {
  console.error(erreur);
  if (departements.length === 0) {
    $('chargement').textContent = 'Impossible de charger les départements. Rechargez la page.';
  }
}
