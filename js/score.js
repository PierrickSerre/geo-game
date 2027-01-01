// Compares two outlines. Pure functions, no access to the page. Only the shape matters, not the
// size or the position. Rotation matters.

const POINT_COUNT = 200;

// Scale, to be tuned here. The gap is the mean distance between the two outlines, 1 being the mean
// radius of the shape. Measured on the 96 departments: very good drawing 0.03; decent drawing 0.10;
// circle 0.17.
const PERFECT_GAP = 0.045; // up to this gap: 100
const ZERO_GAP = 0.26;      // from this gap on: 0

// Returns the score (integer from 0 to 100), the gap, and both normalized outlines, ready to
// overlay: the gap shown is the one being scored.
export function compare(trace, model) {
  const a = normalize(resample(trace));
  const b = normalize(resample(model));
  const gap = (meanDistance(a, b) + meanDistance(b, a)) / 2;
  return { score: toScore(gap), gap, trace: a, model: b };
}

export function toScore(gap) {
  const success = (ZERO_GAP - gap) / (ZERO_GAP - PERFECT_GAP);
  return Math.round(100 * Math.min(1, Math.max(0, success)));
}

// Level of a score, which sets its color in the interface.
export const level = (score) => (score >= 75 ? 'high' : score >= 45 ? 'medium' : 'low');

// Evenly spaced points along the closed outline.
export function resample(outline, count = POINT_COUNT) {
  const lengths = [0]; // distance covered at each vertex
  outline.forEach((point, i) => {
    lengths.push(lengths[i] + distance(point, outline[(i + 1) % outline.length]));
  });
  const perimeter = lengths.at(-1);

  const points = [];
  let i = 0;
  for (let k = 0; k < count; k++) {
    const target = (k * perimeter) / count;
    while (lengths[i + 1] < target) i++;
    const [x1, y1] = outline[i];
    const [x2, y2] = outline[(i + 1) % outline.length];
    const t = (target - lengths[i]) / (lengths[i + 1] - lengths[i] || 1);
    points.push([x1 + t * (x2 - x1), y1 + t * (y2 - y1)]);
  }
  return points;
}

// Centers on the centroid and scales the root mean square radius to 1.
export function normalize(points) {
  const mean = (values) => values.reduce((s, v) => s + v, 0) / values.length;
  const cx = mean(points.map((p) => p[0]));
  const cy = mean(points.map((p) => p[1]));
  const radius = Math.sqrt(mean(points.map(([x, y]) => (x - cx) ** 2 + (y - cy) ** 2)));
  return points.map(([x, y]) => [(x - cx) / radius, (y - cy) / radius]);
}

// Mean distance from the points to the nearest segment of the outline.
function meanDistance(points, outline) {
  let sum = 0;
  for (const point of points) {
    let min = Infinity;
    outline.forEach((start, i) => {
      min = Math.min(min, distanceToSegment(point, start, outline[(i + 1) % outline.length]));
    });
    sum += min;
  }
  return sum / points.length;
}

function distanceToSegment(point, [x1, y1], [x2, y2]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const projection = ((point[0] - x1) * dx + (point[1] - y1) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.min(1, Math.max(0, projection));
  return distance(point, [x1 + t * dx, y1 + t * dy]);
}

function distance(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}
