// Overlaid outlines: summary of a round, and illustrations of the pages.
import { fitToFrame, project } from './geo.js';
import { compare, resample } from './score.js';

// Places the compared outlines in the same frame, with the opponent's drawing if there is one:
// rivalRound = { score, trace }. Without a drawing, when time was up, comparison or the trace of the
// opponent is null.
export function overlay(comparison, rivalRound, outline) {
  const other = rivalRound?.trace ? compare(rivalRound.trace, outline) : null;
  const model = (comparison ?? other)?.model ?? outline;
  const outlines = [comparison?.trace, model, other?.trace];
  const placed = fitToFrame(outlines.filter(Boolean));
  const [trace, placedModel, rivalTrace] = outlines.map((o) => (o ? placed.shift() : null));
  const rival = rivalRound && { score: rivalRound.score, trace: rivalTrace };
  return { trace, model: placedModel, rival };
}

export const toPath = (outline, closed = true) =>
  `M${outline.map((p) => p.map((v) => (v * 100).toFixed(1)).join(' ')).join('L')}${closed ? 'Z' : ''}`;

// SVG of the given outlines, in this order: { model, rival, trace }. Missing ones are skipped.
export function thumbnail(outlines) {
  const paths = ['model', 'rival', 'trace'].filter((name) => outlines[name])
    .map((name) => `<path class="${name}" d="${toPath(outlines[name])}"/>`);
  return `<svg class="thumb" viewBox="0 0 100 100" aria-hidden="true">${paths.join('')}</svg>`;
}

// Shape of one or several neighboring departments, as they are on the map.
export function regionShape(departments) {
  const outlines = fitToFrame(departments.map(({ ring }) => project(ring, 46.5)), 0.04);
  return `<svg class="region" viewBox="0 0 100 100" aria-hidden="true"><path d="${outlines.map((outline) => toPath(outline)).join('')}"/></svg>`;
}

// Imitates a drawing from memory: the real outline, smoothed and a little off. "phase" changes the
// mistakes made.
export function imitate(outline, phase) {
  const [frame] = fitToFrame([resample(outline, 160)], 0.14);
  const count = frame.length;
  return frame.map((_, i) => {
    let [x, y] = [0, 0];
    for (let j = -3; j <= 3; j++) {
      const point = frame[(i + j + count) % count];
      x += point[0] / 7;
      y += point[1] / 7;
    }
    const angle = (2 * Math.PI * i) / count;
    return [
      x + 0.022 * Math.sin(3 * angle + phase) + 0.01 * Math.sin(7 * angle + 2 * phase),
      y + 0.022 * Math.cos(2 * angle + phase) + 0.01 * Math.sin(5 * angle + phase),
    ];
  });
}

// Example of a round on a sheet of paper, with the opponent's drawing in a duel.
export function sketch(outline, duel = false) {
  const [model] = fitToFrame([outline], 0.14);
  return thumbnail({ model, trace: imitate(outline, 1), rival: duel && imitate(outline, 4) });
}
