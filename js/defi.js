// Défi du jour : chaque date donne les mêmes départements à tout le monde,
// sans serveur. Fonctions pures, sans accès à la page.
import { niveau } from './score.js';

const JOUR = 24 * 60 * 60 * 1000;
const PREMIER_JOUR = Date.UTC(2027, 0, 1); // défi n° 1
const CARRES = { haut: '🟩', moyen: '🟨', bas: '🟥' };

// Numéro du défi, selon la date locale du joueur. Date.UTC évite les
// décalages dus aux changements d'heure.
export function numeroDuDefi(date = new Date()) {
  const jour = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((jour - PREMIER_JOUR) / JOUR) + 1;
}

// Les départements sont mélangés puis distribués jour après jour, comme un
// paquet de cartes : aucun ne revient avant que le paquet soit épuisé.
// Attention : modifier cette fonction change les défis de tous les joueurs.
export function tirerDefi(departements, numero, nombre) {
  const joursParPaquet = Math.floor(departements.length / nombre);
  const paquet = Math.floor((numero - 1) / joursParPaquet);
  const rang = (numero - 1) - paquet * joursParPaquet;
  const hasard = generateur(paquet);
  const melange = [...departements];
  for (let i = melange.length - 1; i > 0; i--) {
    const j = Math.floor(hasard() * (i + 1));
    [melange[i], melange[j]] = [melange[j], melange[i]];
  }
  return melange.slice(rang * nombre, (rang + 1) * nombre);
}

// Générateur pseudo-aléatoire « mulberry32 » : la même graine donne toujours
// la même suite, dans tous les navigateurs (contrairement à Math.random).
function generateur(graine) {
  let a = (graine * 0x9e3779b1) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Temps restant avant le prochain défi, à minuit : « 5 h 12 » ou « 8 min ».
export function tempsRestant(date = new Date()) {
  const minuit = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const minutes = Math.ceil((minuit - date) / 60000);
  const heures = Math.floor(minutes / 60);
  // \u00a0 : espace insécable, pour ne pas couper la durée en fin de ligne.
  return heures > 0
    ? `${heures}\u00a0h\u00a0${String(minutes % 60).padStart(2, '0')}`
    : `${minutes}\u00a0min`;
}

// Résultat à envoyer, sans nommer les départements pour ne rien dévoiler.
export function texteAPartager(titre, scores, adresse) {
  const total = scores.reduce((somme, score) => somme + score, 0);
  const carres = scores.map((score) => CARRES[niveau(score)]).join('');
  return `Géo-dessin, ${titre}\n${carres} ${total}/${scores.length * 100}\n${adresse}`;
}
