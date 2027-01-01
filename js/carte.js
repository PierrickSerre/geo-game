// Carte de France en SVG : un tracé par département, sur un quadrillage
// de méridiens et de parallèles.
import { projeter } from './geo.js';

const CADRE = { ouest: -6, est: 9.9, sud: 41, nord: 51.5 }; // en degrés
const PAS = 2;              // un méridien et un parallèle tous les 2 degrés
const LATITUDE_CARTE = 46.5; // la même pour tous, sinon les contours ne se rejoignent pas
const ECHELLE = 100;

const placer = (points) =>
  projeter(points, LATITUDE_CARTE).map(([x, y]) => [x * ECHELLE, y * ECHELLE]);

const enChemin = (points) => `M${points.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}`;

function ajouter(parent, balise, attributs) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', balise);
  for (const [nom, valeur] of Object.entries(attributs)) element.setAttribute(nom, valeur);
  parent.append(element);
  return element;
}

// Remplit le SVG et renvoie une Map : code du département -> son tracé.
export function dessinerCarte(svg, departements) {
  const { ouest, est, sud, nord } = CADRE;
  const [[x1, y1], [x2, y2]] = placer([[ouest, nord], [est, sud]]);
  svg.setAttribute('viewBox', [x1, y1, x2 - x1, y2 - y1].map(Math.round).join(' '));
  svg.replaceChildren();

  const quadrillage = ajouter(svg, 'g', { class: 'quadrillage' });
  const ligne = (points) => ajouter(quadrillage, 'path', { d: enChemin(placer(points)) });
  const etiquette = ([point], dx, dy, texte) => {
    const [x, y] = point;
    ajouter(quadrillage, 'text', { x: x + dx, y: y + dy }).textContent = texte;
  };
  const premier = (borne) => Math.floor(borne / PAS) * PAS + PAS;
  for (let lon = premier(ouest); lon < est; lon += PAS) {
    ligne([[lon, nord], [lon, sud]]);
    const cote = lon === 0 ? '' : lon < 0 ? ' O' : ' E';
    etiquette(placer([[lon, sud]]), 6, -10, `${Math.abs(lon)}°${cote}`);
  }
  for (let lat = premier(sud); lat < nord; lat += PAS) {
    ligne([[ouest, lat], [est, lat]]);
    etiquette(placer([[ouest, lat]]), 10, -8, `${lat}° N`);
  }

  const groupe = ajouter(svg, 'g', { class: 'departements' });
  return new Map(departements.map(({ code, anneau }) => [
    code,
    ajouter(groupe, 'path', { d: `${enChemin(placer(anneau))}Z` }),
  ]));
}
