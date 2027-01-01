// Écran du mode trajet : carte, saisie des départements et fin de partie.
import { dessinerCarteTrajet } from './carte.js';
import { envoyer } from './partage.js';
import { chercher, creerCourse, texteTrajets } from './trajet.js';

const NB_PROPOSITIONS = 5;
const ETATS = { bon: 'sur la route', detour: 'un détour', loin: 'trop loin', aide: 'coup de pouce' };

const $ = (id) => document.getElementById(id);

// jeu : { departements, afficherEcran, adresse, lireRecord, retenirRecord }
export function creerEcranTrajet(jeu) {
  const { departements } = jeu;
  const noms = new Map(departements.map(({ code, nom }) => [code, nom]));
  const champ = $('trajet-champ');
  const liste = $('trajet-propositions');
  let carte = null; // dessinée à la première partie
  let course = null;
  let record = 0;   // avant cette partie
  let propositions = [];
  let choisie = -1; // proposition choisie au clavier

  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  const enListe = (codes) => codes.map((code) => noms.get(code)).join(', ');

  function commencer() {
    course = creerCourse(departements);
    record = jeu.lireRecord();
    jeu.afficherEcran($('trajet'));
    carte ??= dessinerCarteTrajet($('trajet-carte'), departements);
    afficherTrajet();
  }

  function afficherTrajet() {
    const { depart, arrivee, minimum, reussis } = course;
    $('trajet-numero').textContent = `Trajet ${reussis + 1}`;
    $('trajet-titre').replaceChildren(...[depart, ' → ', arrivee].map((element) => {
      if (!noms.has(element)) return element;
      const nom = document.createElement('span'); // évite de couper un nom composé
      nom.textContent = noms.get(element);
      return nom;
    }));
    annoncer(`Par où passer ? ${minimum} départements au minimum.`);
    carte.preparer(depart, arrivee);
    vider();
    afficherEtat();
    // Sur téléphone, le clavier cacherait la carte avant qu'on l'ait regardée.
    const tactile = window.matchMedia('(pointer: coarse)').matches;
    (tactile ? $('trajet-titre') : champ).focus({ preventScroll: true });
  }

  function annoncer(texte, etat = '') {
    $('trajet-message').textContent = texte;
    $('trajet-message').dataset.etat = etat;
  }

  // Essais restants, départements nommés et boutons du moment.
  function afficherEtat() {
    const { essais, nommes, relie, perdu } = course;
    $('points').textContent = essais;
    $('unite').textContent = essais > 1 ? ' essais' : ' essai';
    $('trajet-nommes').replaceChildren(...nommes.map(({ code, etat }) => {
      const element = document.createElement('li');
      element.textContent = noms.get(code);
      element.dataset.etat = etat;
      element.title = ETATS[etat];
      return element;
    }).reverse());
    $('trajet-formulaire').hidden = relie || perdu;
    $('trajet-aide').hidden = relie || perdu;
    $('trajet-aide').disabled = !course.peutAider();
    $('trajet-suivant').hidden = !relie;
    $('trajet-fin').hidden = !perdu;
  }

  // --- Saisie et propositions ---

  function vider() {
    champ.value = '';
    proposer();
  }

  function proposer() {
    const dejaNommes = new Set([course.depart, course.arrivee, ...course.nommes.map(({ code }) => code)]);
    const assez = champ.value.trim().length > 1;
    propositions = assez
      ? chercher(departements, champ.value).propositions.filter(({ code }) => !dejaNommes.has(code))
        .slice(0, NB_PROPOSITIONS)
      : [];
    choisie = -1;
    liste.replaceChildren(...propositions.map(({ code, nom }, i) => {
      const element = document.createElement('li');
      const plaque = document.createElement('span');
      element.id = `proposition-${i}`;
      element.setAttribute('role', 'option');
      plaque.className = 'plaque';
      plaque.textContent = code;
      element.append(plaque, nom);
      element.addEventListener('click', () => jouer(code));
      return element;
    }));
    surligner();
  }

  function surligner() {
    liste.hidden = propositions.length === 0;
    champ.setAttribute('aria-expanded', !liste.hidden);
    [...liste.children].forEach((element, i) => element.setAttribute('aria-selected', i === choisie));
    if (choisie >= 0) champ.setAttribute('aria-activedescendant', `proposition-${choisie}`);
    else champ.removeAttribute('aria-activedescendant');
  }

  function valider() {
    if (choisie >= 0) {
      jouer(propositions[choisie].code);
      return;
    }
    if (!champ.value.trim()) return;
    const { exact, propositions: trouvees } = chercher(departements, champ.value);
    if (exact) jouer(exact.code);
    else annoncer(trouvees.length > 0 ? 'Plusieurs départements possibles : précisez.' : 'Département inconnu.');
  }

  // --- Déroulé ---

  function jouer(code) {
    const nom = noms.get(code);
    const etat = course.nommer(code);
    vider();
    if (etat === 'deja') annoncer(`${nom} est déjà sur la carte.`);
    else if (etat === 'isole') annoncer('La Corse ne touche aucun autre département : essai non compté.');
    else placer(code, etat, `${nom} : ${{
      bon: 'sur la bonne route !', detour: 'pas loin, mais ça rallonge.', loin: 'trop loin de la route.',
    }[etat]}`);
  }

  function aider() {
    const code = course.aider();
    vider();
    placer(code, 'aide', `Passez par ce département : ${noms.get(code)}.`);
    if (!course.relie && !course.perdu) champ.focus({ preventScroll: true });
  }

  function placer(code, etat, message) {
    carte.poser(code, etat);
    annoncer(message, etat);
    if (course.relie) arriver();
    else if (course.perdu) perdre();
    afficherEtat();
    if (course.relie) $('trajet-suivant').focus({ preventScroll: true });
    if (course.perdu) $('trajet-titre').focus({ preventScroll: true });
  }

  function arriver() {
    const { nommes, minimum, reussis } = course;
    jeu.retenirRecord(reussis);
    carte.tracerRoute(course.itineraire());
    if (course.parfait()) annoncer('Trajet parfait ! Un essai gagné.', 'bon');
    else if (nommes.length === minimum) annoncer('Arrivée, avec un coup de pouce !', 'bon');
    else annoncer(`Arrivée ! ${pluriel(nommes.length, 'département')} nommés, ${minimum} suffisaient.`, 'bon');
  }

  function perdre() {
    const { reussis } = course;
    const manquants = course.manquants();
    manquants.forEach((code) => carte.poser(code, 'manque'));
    carte.tracerRoute(course.itineraire());
    $('trajet-titre').textContent = reussis > 0 ? `${pluriel(reussis, 'trajet')} d'affilée` : 'Plus un seul essai !';
    annoncer(`Il manquait : ${enListe(manquants)}.`);
    $('trajet-record').textContent = reussis > record ? 'Nouveau record !' : `Record : ${pluriel(record, 'trajet')}`;
    $('trajet-record').classList.toggle('nouveau', reussis > record);
    $('trajet-partager').textContent = 'Partager';
    $('trajet-partager').hidden = reussis === 0;
  }

  champ.addEventListener('input', proposer);
  champ.addEventListener('keydown', (e) => {
    const pas = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') {
      propositions = [];
      choisie = -1;
      surligner();
    } else if (pas && propositions.length > 0) {
      e.preventDefault();
      // -1 : aucune proposition choisie, on revient à la saisie.
      const nombre = propositions.length + 1;
      choisie = ((choisie + 1 + pas + nombre) % nombre) - 1;
      surligner();
    }
  });
  // Toucher une proposition ou un bouton ne doit pas refermer le clavier du téléphone.
  for (const element of [liste, $('trajet-valider')]) {
    element.addEventListener('mousedown', (e) => e.preventDefault());
  }
  $('trajet-formulaire').addEventListener('submit', (e) => {
    e.preventDefault();
    valider();
  });
  $('trajet-aide').addEventListener('click', aider);
  $('trajet-suivant').addEventListener('click', () => {
    course.suivant();
    afficherTrajet();
  });
  $('trajet-rejouer').addEventListener('click', commencer);
  $('trajet-partager').addEventListener('click', async () => {
    const resultat = await envoyer(texteTrajets(course.reussis, jeu.adresse()));
    if (resultat === 'copie') $('trajet-partager').textContent = 'Copié !';
  });

  // Hauteur vraiment visible : elle diminue quand le clavier du téléphone s'ouvre.
  const mesurer = () => document.documentElement.style
    .setProperty('--vue', `${Math.round(window.visualViewport.height)}px`);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', mesurer);
    mesurer();
  }

  return {
    commencer,
    enCours: () => !course.perdu && (course.reussis > 0 || course.nommes.length > 0),
  };
}
