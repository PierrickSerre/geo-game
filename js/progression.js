// Progression du joueur : record et meilleur score par département pour
// chaque mode, avancement du défi du jour et record du mode trajet. Tout reste dans le navigateur (localStorage).

const CLE = 'geo-game.progression';
export const MODES = ['classique', 'facile'];
const MANCHES_DEFI = 5;

function stockageNavigateur() {
  try {
    return window.localStorage;
  } catch {
    return null; // stockage interdit par le navigateur
  }
}

const estScore = (valeur, maximum) => Number.isInteger(valeur) && valeur >= 0 && valeur <= maximum;

// Ne garde que ce qui est valide : le contenu stocké peut être abîmé ou ancien.
function nettoyer(brut) {
  const donnees = { dernierMode: MODES.includes(brut?.dernierMode) ? brut.dernierMode : MODES[0] };
  for (const mode of MODES) {
    const { record, scores } = brut?.[mode] ?? {};
    donnees[mode] = {
      record: estScore(record, 500) ? record : null,
      scores: Object.fromEntries(Object.entries(scores ?? {}).filter(([, s]) => estScore(s, 100))),
    };
  }
  donnees.defi = nettoyerDefi(brut?.defi);
  donnees.trajets = estScore(brut?.trajets, 10000) ? brut.trajets : 0; // record : trajets d'affilée
  return donnees;
}

// defi : { numero, resultats: [{ score, trace }], dernierFini, serie }
function nettoyerDefi(brut) {
  const entier = (valeur) => (Number.isInteger(valeur) ? valeur : null);
  const resultats = Array.isArray(brut?.resultats) ? brut.resultats : [];
  const valides = resultats.length <= MANCHES_DEFI && resultats.every((r) =>
    estScore(r?.score, 100) && Array.isArray(r.trace) && r.trace.length > 2
    && r.trace.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)));
  return {
    numero: entier(brut?.numero),
    resultats: valides ? resultats : [],
    dernierFini: entier(brut?.dernierFini),
    serie: entier(brut?.serie) ?? 0,
  };
}

export function creerProgression(stockage = stockageNavigateur()) {
  let donnees = nettoyer(null); // sert seule si le stockage est indisponible

  // Relu à chaque fois : le jeu peut être ouvert dans un autre onglet.
  function lire() {
    try {
      const texte = stockage?.getItem(CLE);
      if (texte !== undefined) donnees = nettoyer(JSON.parse(texte));
    } catch {
      // Contenu illisible ou stockage bloqué : on garde les données en mémoire.
    }
    return donnees;
  }

  function ecrire() {
    try {
      stockage?.setItem(CLE, JSON.stringify(donnees));
    } catch {
      // Stockage plein ou bloqué : la progression durera le temps de la visite.
      stockage = null;
    }
  }

  return {
    lire,
    // Renvoie le meilleur score précédent du département, ou null.
    enregistrerManche(mode, code, score) {
      const { scores } = lire()[mode];
      const precedent = scores[code] ?? null;
      scores[code] = Math.max(score, precedent ?? 0);
      donnees.dernierMode = mode;
      ecrire();
      return precedent;
    },
    // Renvoie le record précédent, ou null.
    enregistrerPartie(mode, total) {
      const progres = lire()[mode];
      const precedent = progres.record;
      progres.record = Math.max(total, precedent ?? 0);
      ecrire();
      return precedent;
    },
    // Avancement du défi donné : manches déjà jouées et série de jours en cours.
    lireDefi(numero) {
      const { defi } = lire();
      const enSerie = defi.dernierFini === numero || defi.dernierFini === numero - 1;
      return {
        resultats: defi.numero === numero ? defi.resultats : [],
        serie: enSerie ? defi.serie : 0,
      };
    },
    // Ajoute une manche au défi. La série grandit quand il est terminé.
    enregistrerDefi(numero, resultat) {
      const { defi } = lire();
      if (defi.numero !== numero) Object.assign(defi, { numero, resultats: [] });
      if (defi.resultats.length >= MANCHES_DEFI) return; // déjà fini dans un autre onglet
      defi.resultats.push(resultat);
      if (defi.resultats.length === MANCHES_DEFI) {
        defi.serie = defi.dernierFini === numero - 1 ? defi.serie + 1 : 1;
        defi.dernierFini = numero;
      }
      ecrire();
    },
    enregistrerTrajets(nombre) {
      const { trajets } = lire();
      donnees.trajets = Math.max(trajets, nombre);
      ecrire();
    },
    effacer() {
      donnees = nettoyer(null);
      ecrire();
    },
  };
}
