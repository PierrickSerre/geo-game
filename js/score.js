// Comparaison de deux contours. Fonctions pures, sans accès à la page.
// Seule la forme compte, ni la taille ni la position. La rotation compte.

const NB_POINTS = 200;

// Barème, à ajuster ici. L'écart est la distance moyenne entre les deux
// contours, 1 étant le rayon moyen de la forme. Repères mesurés sur les
// 96 départements : très bon dessin 0,03 ; dessin correct 0,10 ; cercle 0,17.
const ECART_PARFAIT = 0.045; // jusqu'à cet écart : 100
const ECART_NUL = 0.26;      // à partir de cet écart : 0

// Renvoie le score (entier de 0 à 100), l'écart, et les deux contours
// normalisés, à superposer : l'écart affiché est celui qui est noté.
export function comparer(trace, modele) {
  const a = normaliser(reechantillonner(trace));
  const b = normaliser(reechantillonner(modele));
  const ecart = (distanceMoyenne(a, b) + distanceMoyenne(b, a)) / 2;
  return { score: convertirEnScore(ecart), ecart, trace: a, modele: b };
}

export function convertirEnScore(ecart) {
  const reussite = (ECART_NUL - ecart) / (ECART_NUL - ECART_PARFAIT);
  return Math.round(100 * Math.min(1, Math.max(0, reussite)));
}

// Niveau associé à un score, qui donne sa couleur dans l'interface.
export const niveau = (score) => (score >= 75 ? 'haut' : score >= 45 ? 'moyen' : 'bas');

// Points équidistants le long du contour fermé.
export function reechantillonner(contour, nombre = NB_POINTS) {
  const cumuls = [0]; // distance parcourue à chaque sommet
  contour.forEach((point, i) => {
    cumuls.push(cumuls[i] + distance(point, contour[(i + 1) % contour.length]));
  });
  const perimetre = cumuls.at(-1);

  const points = [];
  let i = 0;
  for (let k = 0; k < nombre; k++) {
    const cible = (k * perimetre) / nombre;
    while (cumuls[i + 1] < cible) i++;
    const [x1, y1] = contour[i];
    const [x2, y2] = contour[(i + 1) % contour.length];
    const t = (cible - cumuls[i]) / (cumuls[i + 1] - cumuls[i] || 1);
    points.push([x1 + t * (x2 - x1), y1 + t * (y2 - y1)]);
  }
  return points;
}

// Centre sur le centroïde et ramène le rayon quadratique moyen à 1.
export function normaliser(points) {
  const moyenne = (valeurs) => valeurs.reduce((s, v) => s + v, 0) / valeurs.length;
  const cx = moyenne(points.map((p) => p[0]));
  const cy = moyenne(points.map((p) => p[1]));
  const rayon = Math.sqrt(moyenne(points.map(([x, y]) => (x - cx) ** 2 + (y - cy) ** 2)));
  return points.map(([x, y]) => [(x - cx) / rayon, (y - cy) / rayon]);
}

// Distance moyenne des points au segment le plus proche du contour.
function distanceMoyenne(points, contour) {
  let somme = 0;
  for (const point of points) {
    let min = Infinity;
    contour.forEach((debut, i) => {
      min = Math.min(min, distanceAuSegment(point, debut, contour[(i + 1) % contour.length]));
    });
    somme += min;
  }
  return somme / points.length;
}

function distanceAuSegment(point, [x1, y1], [x2, y2]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const projection = ((point[0] - x1) * dx + (point[1] - y1) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.min(1, Math.max(0, projection));
  return distance(point, [x1 + t * dx, y1 + t * dy]);
}

function distance(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}
