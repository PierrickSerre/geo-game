// Raised map of France, in SVG: a plateau seen at a slight angle, whose departments rise one by
// one.
import { project } from './geo.js';
import { prefersReducedMotion } from './animation.js';
import { level } from './score.js';

const LATITUDE = 46.5;    // the same for all, otherwise the outlines do not meet
const SCALE = 100;
const TILT = 0.91; // vertical squash of the raised maps: 1 = true proportions, seen from above
const CLIFF = 42;       // thickness of the plateau
const LIFT = 46;         // height of a raised department
const STEP_LIFT = 21;   // same in route mode, where there are many of them
const STEP = 3;            // gap between two slices of cliff
const MARGIN = 75;
const TINT_COUNT = 5;     // see --land-0 and --blank-0 in style.css
const ROTATION = 2600;    // one department raised every 2.6 s

const place = (ring, tilt = TILT) => project(ring, LATITUDE)
  .map(([x, y]) => [x * SCALE, y * SCALE * tilt]);

const toPath = (points) => `M${points.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;

function addShape(parent, tag, attributes = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  parent.append(element);
  return element;
}

// Outer contour of a group of departments: shared borders, traversed once in each direction, are
// removed and the rest is chained.
export function silhouette(rings) {
  const edges = new Map();
  for (const ring of rings) {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if (!edges.delete(`${b}|${a}`)) edges.set(`${a}|${b}`, [a, b]);
    });
  }
  const nextByPoint = new Map(); // point -> next points
  for (const [a, b] of edges.values()) {
    nextByPoint.set(`${a}`, [...(nextByPoint.get(`${a}`) ?? []), b]);
  }
  const outlines = [];
  for (const [start, nextPoints] of nextByPoint) {
    while (nextPoints.length > 0) {
      const outline = [];
      let key = start;
      while (nextByPoint.get(key)?.length > 0) {
        const point = nextByPoint.get(key).pop();
        outline.push(point);
        key = `${point}`;
      }
      outlines.push(outline);
    }
  }
  return outlines;
}

// Gives each department a different tint from its neighbors.
function chooseTints(departments) {
  const occupants = new Map(); // point -> codes of the departments going through it
  for (const { code, ring } of departments) {
    for (const point of ring) occupants.set(`${point}`, [...(occupants.get(`${point}`) ?? []), code]);
  }
  const tints = new Map();
  const usage = Array(TINT_COUNT).fill(0);
  for (const { code, ring } of departments) {
    const taken = new Set(ring.flatMap((p) => occupants.get(`${p}`)).map((c) => tints.get(c)));
    const free = usage.map((_, i) => i).filter((i) => !taken.has(i));
    const tint = (free.length > 0 ? free : [0]).reduce((a, b) => (usage[b] < usage[a] ? b : a));
    tints.set(code, tint);
    usage[tint] += 1;
  }
  return tints;
}

// Stacks copies of a shape to give it thickness.
function stack(parent, height, tag, attributes) {
  const slices = [];
  for (let h = 0; h < height; h += STEP) {
    const lightness = 28 + 24 * (h / height); // darker towards the bottom
    slices.push(addShape(parent, tag, { ...attributes, class: 'cliff', fill: `hsl(28 42% ${lightness}%)` }));
  }
  return slices;
}

// The plateau and its departments, shared by both raised maps. sideMargin: room left on each side
// for the shoals.
function drawPlateau(svg, departments, sideMargin = MARGIN) {
  const outlines = new Map(departments.map((d) => [d.code, place(d.ring)]));
  const tints = chooseTints(departments);
  const { left, top, width, height } = bounds([...outlines.values()].flat());
  svg.setAttribute('viewBox', [
    left - sideMargin, top - MARGIN, width + 2 * sideMargin, height + 2 * MARGIN + CLIFF,
  ].map(Math.round).join(' '));
  svg.replaceChildren();

  const key = `coast-${svg.id}`; // one id per map
  const defs = addShape(svg, 'defs');
  const coasts = silhouette(departments.map((d) => d.ring))
    .filter((outline) => outline.length > 10); // drops the gaps between departments
  addShape(defs, 'path', { id: key, d: coasts.map((c) => toPath(place(c))).join('') });

  // Shoals: light halos around the coasts.
  for (const haloWidth of [150, 95, 45]) {
    addShape(svg, 'use', { href: `#${key}`, class: 'shoal', y: CLIFF, 'stroke-width': haloWidth });
  }
  stack(svg, CLIFF, 'use', { href: `#${key}` })
    .forEach((slice, i) => slice.setAttribute('y', CLIFF - i * STEP));

  const ground = addShape(svg, 'g');
  const shapes = new Map(departments.map(({ code }) => [code, addShape(ground, 'path', {
    d: toPath(outlines.get(code)),
    class: 'department',
    style: `--land: var(--land-${tints.get(code)}); --blank: var(--blank-${tints.get(code)})`,
    'data-code': code,
  })]));
  addShape(svg, 'use', { href: `#${key}`, class: 'coastline' });
  return { outlines, ground, shapes, frame: { left, right: left + width } };
}

// Center of a department, to place a text or a marker.
const centerOf = (outline) => [0, 1].map((i) => outline.reduce((s, p) => s + p[i], 0) / outline.length);

// Makes an element rise, with a slight bounce.
const rise = (element, h) => element.animate(
  [{ transform: 'translateY(0)' }, { transform: `translateY(${-h}px)` }],
  { duration: prefersReducedMotion() ? 0 : 450, easing: 'cubic-bezier(.3, 1.6, .5, 1)', fill: 'forwards' },
);

// Returns { colorize }, to show the player's scores on the map.
export function drawMap(svg, departments) {
  const { outlines, ground, shapes } = drawPlateau(svg, departments);
  const front = addShape(svg, 'g', { class: 'raised' });

  let current = null;
  let scores = {}; // code -> best score
  function raise(code) {
    if (code === current) return;
    current = code;
    front.replaceChildren();
    const outline = outlines.get(code);
    const d = toPath(outline);
    const slices = stack(front, LIFT, 'path', { d });
    const surface = addShape(front, 'path', { d, class: 'surface' });
    const score = scores[code];
    if (score !== undefined) surface.dataset.level = level(score);
    const name = addShape(front, 'text', {
      x: centerOf(outline)[0],
      y: Math.min(...outline.map((p) => p[1])) - 16,
    });
    name.textContent = departments.find((d) => d.code === code).name;
    if (score !== undefined) name.textContent += ` : ${score}`;
    slices.forEach((slice, i) => rise(slice, i * STEP));
    rise(surface, LIFT);
    rise(name, LIFT);
  }

  // A random department at regular intervals, or the one hovered with the mouse or touched with a
  // finger.
  let hovering = false;
  let touchedAt = -Infinity; // time of the last tap
  ground.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    hovering = true;
    raise(e.target.dataset.code);
  });
  svg.addEventListener('pointerleave', () => { hovering = false; });
  ground.addEventListener('click', (e) => {
    touchedAt = performance.now();
    raise(e.target.dataset.code);
  });
  const raiseRandom = () => raise(departments[Math.floor(Math.random() * departments.length)].code);
  raiseRandom();
  setInterval(() => {
    const visible = svg.getClientRects().length > 0 && !document.hidden;
    const justTouched = performance.now() - touchedAt < 2 * ROTATION;
    if (visible && !hovering && !justTouched && !prefersReducedMotion()) raiseRandom();
  }, ROTATION);

  return {
    // Colors the departments already drawn; the others wait, in grey blue. Before the first game,
    // the map keeps its natural colors.
    colorize(newScores, hasPlayed) {
      scores = newScores;
      svg.classList.toggle('with-progress', hasPlayed);
      for (const [code, trace] of shapes) {
        if (scores[code] === undefined) delete trace.dataset.level;
        else trace.dataset.level = level(scores[code]);
      }
      const code = current;
      current = null;
      raise(code); // updates the color and the label
    },
  };
}

// Map of the route and mystery modes, with the same relief. Guessed departments rise and take the color of their state
// (see .step in style.css).
export function drawRouteMap(svg, departments) {
  const { outlines, frame } = drawPlateau(svg, departments, 10); // as large as possible
  // From bottom to top: relief, route, numbers and names.
  const steps = addShape(svg, 'g');
  const routeLayer = addShape(svg, 'g');
  const labels = addShape(svg, 'g');
  const names = new Map(departments.map(({ code, name }) => [code, name]));
  const topOf = (code) => Math.min(...outlines.get(code).map((p) => p[1]));
  const bottomOf = (code) => Math.max(...outlines.get(code).map((p) => p[1]));

  // text: written on the department, its number by default.
  function mark(code, state, text = code) {
    const outline = outlines.get(code);
    const d = toPath(outline);
    const group = addShape(steps, 'g', { class: 'step', 'data-state': state, 'data-code': code });
    // From north to south: each one slightly hides the one behind.
    const next = [...steps.children].find((g) => g !== group && bottomOf(g.dataset.code) > bottomOf(code));
    if (next) next.before(group);
    const slices = stack(group, STEP_LIFT, 'path', { d });
    const surface = addShape(group, 'path', { d, class: 'surface' });
    slices.forEach((slice, i) => rise(slice, i * STEP));
    rise(surface, STEP_LIFT);
    const box = bounds(outline);
    const [x, y] = centerOf(outline);
    if (Math.max(box.width, box.height) < 45) { // no room for a number
      rise(addShape(labels, 'circle', { cx: x, cy: y, r: 26, class: 'spot', 'data-state': state }), STEP_LIFT);
      return;
    }
    const number = addShape(labels, 'text', { x, y, class: 'number', dy: '0.35em', 'data-state': state });
    number.textContent = text;
    rise(number, STEP_LIFT);
  }

  const isMarked = (code) => steps.querySelector(`[data-code="${code}"]`) !== null;

  function clear() {
    for (const layer of [steps, routeLayer, labels]) layer.replaceChildren();
  }

  // Writes the name of a department above or below it.
  function label(code, above = true) {
    const name = addShape(labels, 'text', {
      class: 'step-name',
      y: above ? topOf(code) - STEP_LIFT - 14 : bottomOf(code) + 8,
      'dominant-baseline': above ? 'auto' : 'hanging',
    });
    name.textContent = names.get(code);
    // A long name near an edge stays over the map.
    const half = name.getComputedTextLength() / 2;
    const [x] = centerOf(outlines.get(code));
    name.setAttribute('x', Math.min(Math.max(x, frame.left + half), frame.right - half));
  }

  return {
    clear,
    label,
    // Clears the previous route and places the start and the end.
    prepare(start, end) {
      clear();
      // Name of the northernmost above, the other below: nothing in between.
      const north = bottomOf(start) < bottomOf(end) ? start : end;
      for (const code of [start, end]) {
        mark(code, 'end');
        label(code, code === north);
      }
    },
    mark,
    isMarked,
    // Links the steps, from start to end.
    drawRoute(codes) {
      const points = codes.map((code) => centerOf(outlines.get(code)))
        .map(([x, y]) => `${x.toFixed(1)} ${(y - STEP_LIFT).toFixed(1)}`);
      const line = addShape(routeLayer, 'path', { class: 'route-line', d: `M${points.join('L')}`, pathLength: 1 });
      line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
        { duration: prefersReducedMotion() ? 0 : 900, easing: 'ease-in-out', fill: 'forwards' });
    },
  };
}

// Small flat map, to locate a department. Returns { locate }.
export function drawMiniMap(svg, departments) {
  const outlines = new Map(departments.map((d) => [d.code, place(d.ring, 1)]));
  const { left, top, width, height } = bounds([...outlines.values()].flat());
  const margin = 20;
  svg.setAttribute('viewBox', [left - margin, top - margin, width + 2 * margin, height + 2 * margin]
    .map(Math.round).join(' '));
  svg.replaceChildren();
  addShape(svg, 'path', { class: 'country', d: [...outlines.values()].map(toPath).join('') });
  const marker = addShape(svg, 'g');

  return {
    locate(code) {
      const outline = outlines.get(code);
      const box = bounds(outline);
      const center = { cx: box.left + box.width / 2, cy: box.top + box.height / 2 };
      marker.replaceChildren(); // new elements restart the animation
      addShape(marker, 'path', { class: 'located', d: toPath(outline) });
      addShape(marker, 'circle', { class: 'ripple', r: 130, ...center });
      // Paris and its inner suburbs would be invisible without a fixed circle.
      if (Math.max(box.width, box.height) < 45) {
        addShape(marker, 'circle', { class: 'magnifier', r: 42, ...center });
      }
    },
  };
}

// Summary of a duel round on a small flat map: the departments named by each player, over the ones
// given by the game (ends of the route or mystery).
export function drawSummaryMap(svg, departments, { given, mine, rival = [] }) {
  const outlines = new Map(departments.map((d) => [d.code, place(d.ring, 1)]));
  const { left, top, width, height } = bounds([...outlines.values()].flat());
  // Square, like the drawings.
  const side = Math.max(width, height) + 40;
  svg.setAttribute('viewBox', [left + (width - side) / 2, top + (height - side) / 2, side, side]
    .map(Math.round).join(' '));
  const pathOf = (codes) => codes.map((code) => toPath(outlines.get(code))).join('');
  svg.replaceChildren();
  addShape(svg, 'path', { class: 'country', d: pathOf([...outlines.keys()]) });
  for (const [name, codes] of Object.entries({ rival, trace: mine, model: given })) {
    addShape(svg, 'path', { class: name, d: pathOf(codes) });
  }
}

function bounds(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}
