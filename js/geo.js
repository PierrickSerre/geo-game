// Chargement des départements et géométrie de leurs contours.
// Un contour est une liste de points [[x, y], ...], sans répéter le premier.

// Adresse relative à ce module : fonctionne aussi dans un sous-dossier.
const URL_DONNEES = new URL('../data/departements.geojson', import.meta.url);

// Renvoie [{ code, nom, anneau, contour }, ...], trié par code :
// anneau en [longitude, latitude], contour projeté pour être dessiné et noté.
export async function chargerDepartements() {
  const reponse = await fetch(URL_DONNEES);
  if (!reponse.ok) throw new Error(`Données inaccessibles (HTTP ${reponse.status})`);
  const geojson = await reponse.json();
  return geojson.features
    .map(({ properties, geometry }) => {
      const anneau = anneauPrincipal(geometry);
      return { code: properties.code, nom: properties.nom, anneau, contour: projeter(anneau) };
    })
    .sort((a, b) => (a.code < b.code ? -1 : 1));
}

// Contour extérieur du plus grand polygone : les îles et les trous
// (enclaves) sont ignorés. Résultat en [longitude, latitude].
export function anneauPrincipal(geometry) {
  const polygones = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const anneaux = polygones.map((polygone) => polygone[0]);
  const plusGrand = anneaux.reduce((a, b) => (aire(b) > aire(a) ? b : a));
  return plusGrand.slice(0, -1); // en GeoJSON, le dernier point répète le premier
}

// Aire par la formule des lacets. En degrés, donc valable seulement pour
// comparer des polygones proches les uns des autres.
function aire(anneau) {
  const [x0, y0] = anneau[0]; // origine locale, pour limiter les erreurs d'arrondi
  let somme = 0;
  anneau.forEach(([x1, y1], i) => {
    const [x2, y2] = anneau[(i + 1) % anneau.length];
    somme += (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  });
  return Math.abs(somme) / 2;
}

// Projection locale : les longitudes sont resserrées selon la latitude
// (celle du milieu du contour par défaut), et y est inversé car il
// descend à l'écran.
export function projeter(anneau, latitude = latitudeMoyenne(anneau)) {
  const facteur = Math.cos((latitude * Math.PI) / 180);
  return anneau.map(([lon, lat]) => [lon * facteur, -lat]);
}

function latitudeMoyenne(anneau) {
  const { minY, maxY } = limites(anneau);
  return (minY + maxY) / 2;
}

// Centre des contours dans le carré [0, 1] x [0, 1], sans les déformer
// et en gardant leurs positions relatives.
export function cadrer(contours, marge = 0.1) {
  const { minX, maxX, minY, maxY } = limites(contours.flat());
  const echelle = (1 - 2 * marge) / Math.max(maxX - minX, maxY - minY);
  const centreX = (minX + maxX) / 2;
  const centreY = (minY + maxY) / 2;
  return contours.map((contour) => contour.map(([x, y]) => [
    0.5 + (x - centreX) * echelle,
    0.5 + (y - centreY) * echelle,
  ]));
}

function limites(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}
