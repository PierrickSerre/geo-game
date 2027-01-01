// Règles du mode trajet : relier deux départements en nommant ceux qu'il faut
// traverser. Chaque trajet réussi en amène un plus long ; les essais non
// utilisés servent pour la suite.

const ESSAIS_EN_PLUS = 4;  // au départ, en plus du strict nécessaire
const COUT_AIDE = 2;
const ETAPES_MIN = 2;      // départements à traverser au premier trajet
const ETAPES_MAX = 8;
// Trop petits pour être un départ ou une arrivée visibles sur la carte.
const PETITE_COURONNE = ['75', '92', '93', '94'];

// Map code -> ensemble des codes voisins : ceux qui partagent une portion de
// frontière, un simple point commun ne suffisant pas.
export function trouverVoisins(departements) {
  const voisins = new Map(departements.map(({ code }) => [code, new Set()]));
  const aretes = new Map(); // portion de frontière -> premier département rencontré
  for (const { code, anneau } of departements) {
    anneau.forEach((a, i) => {
      const cle = [`${a}`, `${anneau[(i + 1) % anneau.length]}`].sort().join('|');
      const autre = aretes.get(cle);
      if (autre === undefined) {
        aretes.set(cle, code);
      } else if (autre !== code) {
        voisins.get(code).add(autre);
        voisins.get(autre).add(code);
      }
    });
  }
  return voisins;
}

// Chemin le plus court, extrémités comprises, ou null s'il n'existe pas
// (Corse). Les départements de « nommes » ne coûtent presque rien : on obtient
// alors la façon la plus rapide de terminer un trajet commencé.
export function chemin(voisins, depart, arrivee, nommes = new Set()) {
  const cout = (code) => {
    if (nommes.has(code)) return 0.0001;
    return PETITE_COURONNE.includes(code) ? 1.001 : 1; // évitée à longueur égale
  };
  const couts = new Map([[depart, 0]]);
  const precedents = new Map();
  const aVisiter = new Set([depart]);
  while (aVisiter.size > 0) {
    const code = [...aVisiter].reduce((a, b) => (couts.get(b) < couts.get(a) ? b : a));
    if (code === arrivee) break;
    aVisiter.delete(code);
    for (const voisin of voisins.get(code)) {
      const total = couts.get(code) + cout(voisin);
      if (total < (couts.get(voisin) ?? Infinity)) {
        couts.set(voisin, total);
        precedents.set(voisin, code);
        aVisiter.add(voisin);
      }
    }
  }
  if (!couts.has(arrivee)) return null;
  const etapes = [arrivee];
  while (etapes[0] !== depart) etapes.unshift(precedents.get(etapes[0]));
  return etapes;
}

// Une partie. L'état est lisible directement ; seules les méthodes le changent.
export function creerCourse(departements, hasard = Math.random) {
  const voisins = trouverVoisins(departements);
  const villes = departements.map(({ code }) => code)
    .filter((code) => voisins.get(code).size > 0 && !PETITE_COURONNE.includes(code))
    .filter((code) => chemin(voisins, '45', code)); // sans la Corse
  const auSort = (liste) => liste[Math.floor(hasard() * liste.length)];

  const course = {
    reussis: 0,
    essais: ESSAIS_EN_PLUS,
    depart: null,
    arrivee: null,
    minimum: 0,   // départements à traverser, au mieux
    nommes: [],   // [{ code, etat }], etat : 'bon' | 'detour' | 'loin' | 'aide'
    relie: false,
    perdu: false,

    // Tire le trajet suivant, et donne les essais qu'il demande.
    suivant() {
      const etapes = Math.min(ETAPES_MIN + Math.floor(course.reussis / 2), ETAPES_MAX);
      const dejaVus = [course.depart, course.arrivee];
      let choix = [];
      while (choix.length === 0) {
        course.depart = auSort(villes.filter((code) => !dejaVus.includes(code)));
        choix = villes.filter((code) => !dejaVus.includes(code)
          && chemin(voisins, course.depart, code).length === etapes + 2);
      }
      course.arrivee = auSort(choix);
      course.minimum = etapes;
      course.essais += etapes;
      course.nommes = [];
      course.relie = false;
    },

    // Propose un département. Renvoie son état, ou 'deja' ou 'isole' : dans
    // ces deux cas, l'essai n'est pas compté.
    nommer(code) {
      const { depart, arrivee } = course;
      if (code === depart || code === arrivee || course.nommes.some((n) => n.code === code)) return 'deja';
      const aller = chemin(voisins, depart, code);
      if (!aller) return 'isole';
      const retour = chemin(voisins, code, arrivee);
      const enPlus = aller.length + retour.length - 1 - (course.minimum + 2);
      let etat = 'loin';
      if (enPlus === 0) etat = 'bon';
      else if (enPlus <= 2) etat = 'detour';
      poser(code, etat, 1);
      return etat;
    },

    peutAider: () => !course.relie && !course.perdu && course.essais > COUT_AIDE,

    // Nomme un département utile à la place du joueur. Renvoie son code.
    aider() {
      const code = course.manquants()[0];
      poser(code, 'aide', COUT_AIDE);
      return code;
    },

    // Étapes de l'itinéraire le plus rapide à terminer, extrémités comprises.
    itineraire() {
      const nommes = new Set(course.nommes.map(({ code }) => code));
      return chemin(voisins, course.depart, course.arrivee, nommes);
    },

    // Ce qu'il reste à nommer sur cet itinéraire.
    manquants() {
      return course.itineraire().slice(1, -1)
        .filter((code) => !course.nommes.some((n) => n.code === code));
    },

    parfait: () => course.relie && course.nommes.length === course.minimum
      && course.nommes.every(({ etat }) => etat !== 'aide'),
  };

  function poser(code, etat, cout) {
    course.nommes.push({ code, etat });
    course.essais -= cout;
    if (course.manquants().length === 0) {
      course.relie = true;
      course.reussis += 1;
      if (course.parfait()) course.essais += 1;
    } else if (course.essais <= 0) {
      course.perdu = true;
    }
  }

  course.suivant();
  return course;
}

// « Côte-d'Or » -> ['cote', 'd', 'or']
const enMots = (texte) => texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Cherche par nom (accents, tirets et espaces sont ignorés) ou par numéro.
// Renvoie { exact, propositions }, exact étant le seul département possible
// ou celui dont c'est le nom complet, sinon null.
export function chercher(departements, saisie) {
  const texte = enMots(saisie).join('');
  if (!texte) return { exact: null, propositions: [] };
  const parNumero = /^\d/.test(texte);
  const propositions = departements.filter(({ code, nom }) => {
    if (parNumero) return code.toLowerCase().startsWith(texte);
    const mots = enMots(nom);
    return mots.some((_, i) => mots.slice(i).join('').startsWith(texte));
  });
  const complet = propositions.find(({ code, nom }) =>
    (parNumero ? code.toLowerCase() : enMots(nom).join('')) === texte);
  const exact = complet ?? (propositions.length === 1 ? propositions[0] : null);
  // Le nom complet d'abord, puis ceux qui commencent par la saisie.
  const rang = (d) => (d === complet ? 0 : enMots(d.nom).join('').startsWith(texte) ? 1 : 2);
  propositions.sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, 'fr'));
  return { exact, propositions };
}

export function texteTrajets(reussis, adresse) {
  const nombre = reussis > 1 ? `${reussis} trajets` : `${reussis} trajet`;
  return `Geografix, mode trajet\n🧭 ${nombre} d'affilée à travers la France. Tu fais mieux ?\n${adresse}`;
}
