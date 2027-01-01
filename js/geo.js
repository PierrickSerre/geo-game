// Loads the departments and handles the geometry of their outlines. An outline is a list of points
// [[x, y], ...], without repeating the first one.

// Address relative to this module: also works in a subfolder.
const DATA_URL = new URL('../data/departments.geojson', import.meta.url);

// Returns [{ code, name, ring, outline }, ...], sorted by code: ring in [longitude, latitude],
// outline projected to be drawn and scored.
export async function loadDepartments() {
  const response = await fetch(DATA_URL);
  if (!response.ok) throw new Error(`Data unavailable (HTTP ${response.status})`);
  const geojson = await response.json();
  return geojson.features
    .map(({ properties, geometry }) => {
      const ring = mainRing(geometry);
      return { code: properties.code, name: properties.nom, ring, outline: project(ring) };
    })
    .sort((a, b) => (a.code < b.code ? -1 : 1));
}

// Outer ring of the largest polygon: islands and holes (enclaves) are ignored. Result in
// [longitude, latitude].
export function mainRing(geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const rings = polygons.map((polygon) => polygon[0]);
  const largest = rings.reduce((a, b) => (area(b) > area(a) ? b : a));
  return largest.slice(0, -1); // in GeoJSON, the last point repeats the first
}

// Area by the shoelace formula. In degrees, so only valid to compare polygons close to each other.
function area(ring) {
  const [x0, y0] = ring[0]; // local origin, to limit rounding errors
  let sum = 0;
  ring.forEach(([x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  });
  return Math.abs(sum) / 2;
}

// Local projection: longitudes are narrowed according to the latitude (the middle one of the
// outline by default), and y is flipped because it goes down on screen.
export function project(ring, latitude = middleLatitude(ring)) {
  const factor = Math.cos((latitude * Math.PI) / 180);
  return ring.map(([lon, lat]) => [lon * factor, -lat]);
}

function middleLatitude(ring) {
  const { minY, maxY } = bounds(ring);
  return (minY + maxY) / 2;
}

// Centers the outlines in the square [0, 1] x [0, 1], without distorting them and keeping their
// relative positions.
export function fitToFrame(outlines, margin = 0.1) {
  const { minX, maxX, minY, maxY } = bounds(outlines.flat());
  const scale = (1 - 2 * margin) / Math.max(maxX - minX, maxY - minY);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  return outlines.map((outline) => outline.map(([x, y]) => [
    0.5 + (x - centerX) * scale,
    0.5 + (y - centerY) * scale,
  ]));
}

function bounds(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}
