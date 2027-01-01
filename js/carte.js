// Carte de France en relief, en SVG : un plateau vu de biais, dont les
// départements se soulèvent un par un.
import { projeter } from './geo.js';
import { animationsReduites } from './animation.js';
import { niveau } from './score.js';

const LATITUDE = 46.5;    // la même pour tous, sinon les contours ne se rejoignent pas
const ECHELLE = 100;
const INCLINAISON = 0.82; // écrasement vertical : 1 = vue de dessus
const FALAISE = 42;       // épaisseur du plateau
const LEVEE = 46;         // hauteur d'un département soulevé
const LEVEE_ETAPE = 21;   // idem dans le mode trajet, où ils sont nombreux
const PAS = 3;            // écart entre deux tranches de falaise
const MARGE = 75;
const NB_TEINTES = 5;     // voir --terre-0 et --vierge-0 dans style.css
const ROTATION = 2600;    // un département soulevé toutes les 2,6 s

const placer = (anneau) => projeter(anneau, LATITUDE)
  .map(([x, y]) => [x * ECHELLE, y * ECHELLE * INCLINAISON]);

const enChemin = (points) => `M${points.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;

function ajouter(parent, balise, attributs = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', balise);
  for (const [nom, valeur] of Object.entries(attributs)) element.setAttribute(nom, valeur);
  parent.append(element);
  return element;
}

// Contour extérieur d'un ensemble de départements : on retire les frontières
// communes, parcourues une fois dans chaque sens, et on chaîne le reste.
export function silhouette(anneaux) {
  const aretes = new Map();
  for (const anneau of anneaux) {
    anneau.forEach((a, i) => {
      const b = anneau[(i + 1) % anneau.length];
      if (!aretes.delete(`${b}|${a}`)) aretes.set(`${a}|${b}`, [a, b]);
    });
  }
  const suites = new Map(); // point -> points suivants
  for (const [a, b] of aretes.values()) {
    suites.set(`${a}`, [...(suites.get(`${a}`) ?? []), b]);
  }
  const contours = [];
  for (const [depart, suivants] of suites) {
    while (suivants.length > 0) {
      const contour = [];
      let cle = depart;
      while (suites.get(cle)?.length > 0) {
        const point = suites.get(cle).pop();
        contour.push(point);
        cle = `${point}`;
      }
      contours.push(contour);
    }
  }
  return contours;
}

// Attribue à chaque département une teinte différente de celle de ses voisins.
function choisirTeintes(departements) {
  const occupants = new Map(); // point -> codes des départements qui y passent
  for (const { code, anneau } of departements) {
    for (const point of anneau) occupants.set(`${point}`, [...(occupants.get(`${point}`) ?? []), code]);
  }
  const teintes = new Map();
  const usages = Array(NB_TEINTES).fill(0);
  for (const { code, anneau } of departements) {
    const prises = new Set(anneau.flatMap((p) => occupants.get(`${p}`)).map((c) => teintes.get(c)));
    const libres = usages.map((_, i) => i).filter((i) => !prises.has(i));
    const teinte = (libres.length > 0 ? libres : [0]).reduce((a, b) => (usages[b] < usages[a] ? b : a));
    teintes.set(code, teinte);
    usages[teinte] += 1;
  }
  return teintes;
}

// Empile des copies d'une forme pour lui donner de l'épaisseur.
function empiler(parent, hauteur, balise, attributs) {
  const tranches = [];
  for (let h = 0; h < hauteur; h += PAS) {
    const clarte = 28 + 24 * (h / hauteur); // plus sombre vers le bas
    tranches.push(ajouter(parent, balise, { ...attributs, class: 'falaise', fill: `hsl(28 42% ${clarte}%)` }));
  }
  return tranches;
}

// Le plateau et ses départements, communs aux deux cartes en relief.
// margeCote : place laissée à gauche et à droite pour les hauts-fonds.
function dessinerPlateau(svg, departements, margeCote = MARGE) {
  const contours = new Map(departements.map((d) => [d.code, placer(d.anneau)]));
  const teintes = choisirTeintes(departements);
  const { gauche, haut, largeur, hauteur } = limites([...contours.values()].flat());
  svg.setAttribute('viewBox', [
    gauche - margeCote, haut - MARGE, largeur + 2 * margeCote, hauteur + 2 * MARGE + FALAISE,
  ].map(Math.round).join(' '));
  svg.replaceChildren();

  const cle = `cotes-${svg.id}`; // un identifiant par carte
  const defs = ajouter(svg, 'defs');
  const cotes = silhouette(departements.map((d) => d.anneau))
    .filter((contour) => contour.length > 10); // écarte les interstices entre départements
  ajouter(defs, 'path', { id: cle, d: cotes.map((c) => enChemin(placer(c))).join('') });

  // Hauts-fonds : des halos clairs autour des côtes.
  for (const epaisseur of [150, 95, 45]) {
    ajouter(svg, 'use', { href: `#${cle}`, class: 'haut-fond', y: FALAISE, 'stroke-width': epaisseur });
  }
  empiler(svg, FALAISE, 'use', { href: `#${cle}` })
    .forEach((tranche, i) => tranche.setAttribute('y', FALAISE - i * PAS));

  const sol = ajouter(svg, 'g');
  const traces = new Map(departements.map(({ code }) => [code, ajouter(sol, 'path', {
    d: enChemin(contours.get(code)),
    class: 'departement',
    style: `--terre: var(--terre-${teintes.get(code)}); --vierge: var(--vierge-${teintes.get(code)})`,
    'data-code': code,
  })]));
  ajouter(svg, 'use', { href: `#${cle}`, class: 'littoral' });
  return { contours, sol, traces, cadre: { gauche, droite: gauche + largeur } };
}

// Centre d'un département, pour y placer un texte ou un repère.
const centrer = (contour) => [0, 1].map((i) => contour.reduce((s, p) => s + p[i], 0) / contour.length);

// Fait monter un élément, avec un léger rebond.
const monter = (element, h) => element.animate(
  [{ transform: 'translateY(0)' }, { transform: `translateY(${-h}px)` }],
  { duration: animationsReduites() ? 0 : 450, easing: 'cubic-bezier(.3, 1.6, .5, 1)', fill: 'forwards' },
);

// Renvoie { colorier }, pour afficher les scores du joueur sur la carte.
export function dessinerCarte(svg, departements) {
  const { contours, sol, traces } = dessinerPlateau(svg, departements);
  const avant = ajouter(svg, 'g', { class: 'souleve' });

  let actuel = null;
  let scores = {}; // code -> meilleur score
  function soulever(code) {
    if (code === actuel) return;
    actuel = code;
    avant.replaceChildren();
    const contour = contours.get(code);
    const d = enChemin(contour);
    const tranches = empiler(avant, LEVEE, 'path', { d });
    const dessus = ajouter(avant, 'path', { d, class: 'dessus' });
    const score = scores[code];
    if (score !== undefined) dessus.dataset.niveau = niveau(score);
    const nom = ajouter(avant, 'text', {
      x: centrer(contour)[0],
      y: Math.min(...contour.map((p) => p[1])) - 16,
    });
    nom.textContent = departements.find((d) => d.code === code).nom;
    if (score !== undefined) nom.textContent += ` : ${score}`;
    tranches.forEach((tranche, i) => monter(tranche, i * PAS));
    monter(dessus, LEVEE);
    monter(nom, LEVEE);
  }

  // Un département au hasard à intervalles réguliers, ou celui qu'on survole
  // à la souris ou qu'on touche du doigt.
  let survol = false;
  let touche = -Infinity; // instant du dernier appui
  sol.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    survol = true;
    soulever(e.target.dataset.code);
  });
  svg.addEventListener('pointerleave', () => { survol = false; });
  sol.addEventListener('click', (e) => {
    touche = performance.now();
    soulever(e.target.dataset.code);
  });
  const auHasard = () => soulever(departements[Math.floor(Math.random() * departements.length)].code);
  auHasard();
  setInterval(() => {
    const visible = svg.getClientRects().length > 0 && !document.hidden;
    const touchee = performance.now() - touche < 2 * ROTATION;
    if (visible && !survol && !touchee && !animationsReduites()) auHasard();
  }, ROTATION);

  return {
    // Colorie les départements déjà dessinés ; les autres attendent, en gris-bleu.
    // Avant la première partie, la carte garde ses couleurs naturelles.
    colorier(nouveauxScores, partieCommencee) {
      scores = nouveauxScores;
      svg.classList.toggle('progression', partieCommencee);
      for (const [code, trace] of traces) {
        if (scores[code] === undefined) delete trace.dataset.niveau;
        else trace.dataset.niveau = niveau(scores[code]);
      }
      const code = actuel;
      actuel = null;
      soulever(code); // met à jour la couleur et l'étiquette
    },
  };
}

// Carte du mode trajet, avec les mêmes reliefs. Les départements nommés se
// soulèvent et prennent la couleur de leur état (voir .etape dans style.css).
export function dessinerCarteTrajet(svg, departements) {
  const { contours, cadre } = dessinerPlateau(svg, departements, 10); // la plus grande possible
  // De bas en haut : reliefs, route, numéros et noms.
  const etapes = ajouter(svg, 'g');
  const route = ajouter(svg, 'g');
  const textes = ajouter(svg, 'g');
  const noms = new Map(departements.map(({ code, nom }) => [code, nom]));
  const sommet = (code) => Math.min(...contours.get(code).map((p) => p[1]));
  const bas = (code) => Math.max(...contours.get(code).map((p) => p[1]));

  function poser(code, etat) {
    const contour = contours.get(code);
    const d = enChemin(contour);
    const groupe = ajouter(etapes, 'g', { class: 'etape', 'data-etat': etat, 'data-code': code });
    // Du nord au sud : chacun cache un peu celui de derrière.
    const suivant = [...etapes.children].find((g) => g !== groupe && bas(g.dataset.code) > bas(code));
    if (suivant) suivant.before(groupe);
    const tranches = empiler(groupe, LEVEE_ETAPE, 'path', { d });
    const dessus = ajouter(groupe, 'path', { d, class: 'dessus' });
    tranches.forEach((tranche, i) => monter(tranche, i * PAS));
    monter(dessus, LEVEE_ETAPE);
    const zone = limites(contour);
    if (Math.max(zone.largeur, zone.hauteur) < 45) return; // pas la place d'un numéro
    const [x, y] = centrer(contour);
    const numero = ajouter(textes, 'text', { x, y, class: 'numero', dy: '0.35em', 'data-etat': etat });
    numero.textContent = code;
    monter(numero, LEVEE_ETAPE);
  }

  return {
    // Efface le trajet précédent et place le départ et l'arrivée.
    preparer(depart, arrivee) {
      for (const calque of [etapes, route, textes]) calque.replaceChildren();
      // Le nom du plus au nord au-dessus, l'autre en dessous : rien entre les deux.
      const nord = bas(depart) < bas(arrivee) ? depart : arrivee;
      for (const code of [depart, arrivee]) {
        poser(code, 'extremite');
        const nom = ajouter(textes, 'text', {
          class: 'nom-etape',
          y: code === nord ? sommet(code) - LEVEE_ETAPE - 14 : bas(code) + 8,
          'dominant-baseline': code === nord ? 'auto' : 'hanging',
        });
        nom.textContent = noms.get(code);
        // Un nom long près d'un bord reste au-dessus de la carte.
        const moitie = nom.getComputedTextLength() / 2;
        const [x] = centrer(contours.get(code));
        nom.setAttribute('x', Math.min(Math.max(x, cadre.gauche + moitie), cadre.droite - moitie));
      }
    },
    poser,
    // Relie les étapes, du départ à l'arrivée.
    tracerRoute(codes) {
      const points = codes.map((code) => centrer(contours.get(code)))
        .map(([x, y]) => `${x.toFixed(1)} ${(y - LEVEE_ETAPE).toFixed(1)}`);
      const ligne = ajouter(route, 'path', { class: 'route', d: `M${points.join('L')}`, pathLength: 1 });
      ligne.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
        { duration: animationsReduites() ? 0 : 900, easing: 'ease-in-out', fill: 'forwards' });
    },
  };
}

// Petite carte à plat, pour situer un département. Renvoie { situer }.
export function dessinerMiniCarte(svg, departements) {
  const contours = new Map(departements.map((d) => [d.code, placer(d.anneau)]));
  const { gauche, haut, largeur, hauteur } = limites([...contours.values()].flat());
  const marge = 20;
  svg.setAttribute('viewBox', [gauche - marge, haut - marge, largeur + 2 * marge, hauteur + 2 * marge]
    .map(Math.round).join(' '));
  svg.replaceChildren();
  ajouter(svg, 'path', { class: 'pays', d: [...contours.values()].map(enChemin).join('') });
  const repere = ajouter(svg, 'g');

  return {
    situer(code) {
      const contour = contours.get(code);
      const zone = limites(contour);
      const centre = { cx: zone.gauche + zone.largeur / 2, cy: zone.haut + zone.hauteur / 2 };
      repere.replaceChildren(); // des éléments neufs relancent l'animation
      ajouter(repere, 'path', { class: 'situe', d: enChemin(contour) });
      ajouter(repere, 'circle', { class: 'onde', r: 130, ...centre });
      // Paris et la petite couronne seraient invisibles sans cercle fixe.
      if (Math.max(zone.largeur, zone.hauteur) < 45) {
        ajouter(repere, 'circle', { class: 'loupe', r: 42, ...centre });
      }
    },
  };
}

function limites(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const gauche = Math.min(...xs);
  const haut = Math.min(...ys);
  return { gauche, haut, largeur: Math.max(...xs) - gauche, hauteur: Math.max(...ys) - haut };
}
