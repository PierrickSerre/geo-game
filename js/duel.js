// Duel par lien : tout le duel (départements, scores et dessins) tient dans
// l'adresse, sans serveur. Fonctions pures, sauf la mémoire en fin de fichier.
import { cadrer } from './geo.js';
import { niveau, reechantillonner } from './score.js';

const VERSION = 1;
const NB_MANCHES = 5;
const NB_POINTS = 48; // par dessin : assez fidèle, et le lien reste court
const TAILLE_PSEUDO = 12;

// Retire les caractères invisibles et coupe sans casser un emoji.
export function nettoyerPseudo(texte) {
  const propre = String(texte).replace(/[\p{C}\s]+/gu, ' ').trim();
  return [...propre].slice(0, TAILLE_PSEUDO).join('').trim();
}

// duel : { tirage: [code, ...], joueurs: [{ pseudo, manches: [{ score, trace }] }] }
// Un joueur : défi à relever. Deux joueurs : duel terminé.
// codes : tous les codes de département, toujours dans le même ordre.
export function encoderDuel({ tirage, joueurs }, codes) {
  const octets = [VERSION, ...tirage.map((code) => codes.indexOf(code)), joueurs.length];
  for (const { pseudo, manches } of joueurs) {
    const nom = new TextEncoder().encode(nettoyerPseudo(pseudo));
    octets.push(nom.length, ...nom);
    for (const { score, trace } of manches) {
      const [points] = cadrer([reechantillonner(trace, NB_POINTS)], 0);
      octets.push(score, ...points.flat().map((v) => Math.round(v * 255)));
    }
  }
  octets.push(...controle(octets));
  return btoa(String.fromCharCode(...octets))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

// Renvoie le duel, ou null si le lien est incomplet ou abîmé.
export function decoderDuel(texte, codes) {
  let octets;
  try {
    const brut = atob(texte.replaceAll('-', '+').replaceAll('_', '/'));
    octets = Array.from(brut, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const somme = octets.splice(-2);
  if (octets[0] !== VERSION || `${somme}` !== `${controle(octets)}`) return null;

  let position = 1;
  const lire = (nombre) => octets.slice(position, position += nombre);
  const tirage = lire(NB_MANCHES).map((i) => codes[i]);
  const [nbJoueurs] = lire(1);
  if (tirage.includes(undefined) || new Set(tirage).size !== NB_MANCHES) return null;
  if (nbJoueurs !== 1 && nbJoueurs !== 2) return null;

  const joueurs = [];
  for (let j = 0; j < nbJoueurs; j++) {
    const [taille] = lire(1);
    const pseudo = nettoyerPseudo(new TextDecoder().decode(new Uint8Array(lire(taille)))) || 'Anonyme';
    const manches = [];
    for (let m = 0; m < NB_MANCHES; m++) {
      const [score] = lire(1);
      const valeurs = lire(2 * NB_POINTS);
      if (!(score <= 100) || valeurs.length !== 2 * NB_POINTS) return null;
      if (Math.max(...valeurs) - Math.min(...valeurs) < 50) return null; // dessin sans étendue
      const trace = Array.from({ length: NB_POINTS }, (_, i) =>
        [valeurs[2 * i] / 255, valeurs[2 * i + 1] / 255]);
      manches.push({ score, trace });
    }
    joueurs.push({ pseudo, manches });
  }
  return position === octets.length ? { tirage, joueurs } : null;
}

// Somme de contrôle de Fletcher : repère un lien coupé ou mal recopié.
function controle(octets) {
  let a = 0;
  let b = 0;
  for (const octet of octets) {
    a = (a + octet) % 255;
    b = (b + a) % 255;
  }
  return [a, b];
}

export const totalDuel = ({ manches }) => manches.reduce((somme, { score }) => somme + score, 0);

export function texteDefi(joueur, adresse) {
  return `Je te défie sur Geografix ! J'ai fait ${totalDuel(joueur)}/500 en dessinant 5 départements de mémoire. À toi :\n${adresse}`;
}

export function texteResultat([a, b], adresse) {
  const ronds = { haut: '🟩', moyen: '🟨', bas: '🟥' };
  const ligne = (j) => `${j.manches.map(({ score }) => ronds[niveau(score)]).join('')} ${totalDuel(j)} ${j.pseudo}`;
  const [premier, second] = totalDuel(b) > totalDuel(a) ? [b, a] : [a, b];
  return `Duel Geografix\n${ligne(premier)}\n${ligne(second)}\n${adresse}`;
}

// Garde le pseudo et les duels déjà joués : rouvrir le lien montre alors le
// résultat, au lieu de permettre un second essai.
const CLE = 'geo-game.duels';
const MAX_DUELS = 20;
const cleDuel = (lien) => lien.slice(-32);

export function creerMemoireDuels(stockage) {
  let donnees = { pseudo: '', joues: [] }; // joues : [[clé, lien du résultat], ...]

  function lire() {
    try {
      const brut = JSON.parse((stockage ?? window.localStorage).getItem(CLE));
      if (brut) {
        donnees = {
          pseudo: nettoyerPseudo(brut.pseudo ?? ''),
          joues: Array.isArray(brut.joues) ? brut.joues.filter(Array.isArray) : [],
        };
      }
    } catch {
      // Stockage bloqué ou illisible : on garde les données en mémoire.
    }
    return donnees;
  }

  function ecrire() {
    try {
      (stockage ?? window.localStorage).setItem(CLE, JSON.stringify(donnees));
    } catch {
      // Tant pis : valable seulement pour cette visite.
    }
  }

  return {
    lirePseudo: () => lire().pseudo,
    retenirPseudo(pseudo) {
      lire().pseudo = pseudo;
      ecrire();
    },
    lireResultat: (lien) => lire().joues.find(([cle]) => cle === cleDuel(lien))?.[1] ?? null,
    retenirResultat(lien, resultat) {
      lire().joues.push([cleDuel(lien), resultat]);
      donnees.joues = donnees.joues.slice(-MAX_DUELS);
      ecrire();
    },
  };
}
