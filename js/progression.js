// Progression du joueur : record et meilleur score par département, pour
// chaque mode. Tout reste dans le navigateur (localStorage).

const CLE = 'geo-game.progression';
export const MODES = ['classique', 'facile'];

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
  return donnees;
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
    effacer() {
      donnees = nettoyer(null);
      ecrire();
    },
  };
}
