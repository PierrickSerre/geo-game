// Route mode rules: link two departments by naming the ones to cross. Each completed route leads to
// a longer one; unused tries carry over.

const HINT_COST = 2;
const SQUARES = { good: '🟩', detour: '🟨', far: '🟥', hint: '🟦' };
const MAX_STEPS = 8; // departments to cross: beyond, there are too few possible routes
// Too small to be a visible start or end on the map.
const INNER_PARIS = ['75', '92', '93', '94'];

// Map code -> set of neighbor codes: those sharing a stretch of border, a single common point not
// being enough.
export function findNeighbors(departments) {
  const neighbors = new Map(departments.map(({ code }) => [code, new Set()]));
  const edges = new Map(); // stretch of border -> first department found
  for (const { code, ring } of departments) {
    ring.forEach((a, i) => {
      const key = [`${a}`, `${ring[(i + 1) % ring.length]}`].sort().join('|');
      const other = edges.get(key);
      if (other === undefined) {
        edges.set(key, code);
      } else if (other !== code) {
        neighbors.get(code).add(other);
        neighbors.get(other).add(code);
      }
    });
  }
  return neighbors;
}

// Shortest path, ends included, or null if there is none (Corsica). Departments in "named" cost
// almost nothing: this gives the fastest way to finish a route already started.
export function shortestPath(neighbors, start, end, named = new Set()) {
  const cost = (code) => {
    if (named.has(code)) return 0.0001;
    return INNER_PARIS.includes(code) ? 1.001 : 1; // avoided when lengths are equal
  };
  const costs = new Map([[start, 0]]);
  const cameFrom = new Map();
  const toVisit = new Set([start]);
  while (toVisit.size > 0) {
    const code = [...toVisit].reduce((a, b) => (costs.get(b) < costs.get(a) ? b : a));
    if (code === end) break;
    toVisit.delete(code);
    for (const neighbor of neighbors.get(code)) {
      const total = costs.get(code) + cost(neighbor);
      if (total < (costs.get(neighbor) ?? Infinity)) {
        costs.set(neighbor, total);
        cameFrom.set(neighbor, code);
        toVisit.add(neighbor);
      }
    }
  }
  if (!costs.has(end)) return null;
  const steps = [end];
  while (steps[0] !== start) steps.unshift(cameFrom.get(steps[0]));
  return steps;
}

// Returns a function picking two departments with the given number of departments to cross between
// them, without the excluded ones.
function createPicker(departments, neighbors, random) {
  const endpoints = departments.map(({ code }) => code)
    .filter((code) => neighbors.get(code).size > 0 && !INNER_PARIS.includes(code))
    .filter((code) => shortestPath(neighbors, '45', code)); // without Corsica
  const pickOne = (list) => list[Math.floor(random() * list.length)];

  return function pick(steps, excluded) {
    const allowed = endpoints.filter((code) => !excluded.includes(code));
    let start = null;
    let choices = [];
    while (choices.length === 0) {
      start = pickOne(allowed);
      choices = allowed.filter((code) => shortestPath(neighbors, start, code).length === steps + 2);
    }
    return [start, pickOne(choices)];
  };
}

// Routes of a duel, as [start, end] pairs: one per number of departments to cross.
export function pickRoutes(departments, lengths, random = Math.random) {
  const pick = createPicker(departments, findNeighbors(departments), random);
  const routes = [];
  for (const steps of lengths) routes.push(pick(steps, routes.flat()));
  return routes;
}

// A run. The state can be read directly; only the methods change it. spare: tries given at the start,
// on top of the strict minimum. steps: departments to cross on the first route. route: [start, end] to
// play that one only, in a duel.
export function createRun(departments, { spare = 4, steps = 2, route = null, random = Math.random } = {}) {
  const neighbors = findNeighbors(departments);
  const pick = createPicker(departments, neighbors, random);

  const run = {
    completed: 0,
    tries: spare,
    start: null,
    end: null,
    minimum: 0,   // departments to cross, at best
    named: [],   // [{ code, state }], state: 'good' | 'detour' | 'far' | 'hint'
    linked: false,
    lost: false,
    spent: 0,     // tries used on this route

    // Picks the next route, and gives the tries it requires.
    next() {
      const length = Math.min(steps + Math.floor(run.completed / 2), MAX_STEPS);
      [run.start, run.end] = route ?? pick(length, [run.start, run.end]);
      run.minimum = shortestPath(neighbors, run.start, run.end).length - 2;
      run.tries += run.minimum;
      run.spent = 0;
      run.named = [];
      run.linked = false;
    },

    // Guesses a department. Returns its state, or 'already' or 'isolated': in those two cases, the
    // try is not counted.
    guess(code) {
      const { start, end } = run;
      if (code === start || code === end || run.named.some((n) => n.code === code)) return 'already';
      const there = shortestPath(neighbors, start, code);
      if (!there) return 'isolated';
      const back = shortestPath(neighbors, code, end);
      const extra = there.length + back.length - 1 - (run.minimum + 2);
      let state = 'far';
      if (extra === 0) state = 'good';
      else if (extra <= 2) state = 'detour';
      mark(code, state, 1);
      return state;
    },

    canHint: () => !run.linked && !run.lost && run.tries > HINT_COST,

    // Names a useful department for the player. Returns its code.
    hint() {
      const code = run.missing()[0];
      mark(code, 'hint', HINT_COST);
      return code;
    },

    // Time is up.
    giveUp() {
      run.lost = true;
    },

    // Steps of the route that is fastest to finish, ends included.
    bestRoute() {
      const named = new Set(run.named.map(({ code }) => code));
      return shortestPath(neighbors, run.start, run.end, named);
    },

    // What is left to name on that route.
    missing() {
      return run.bestRoute().slice(1, -1)
        .filter((code) => !run.named.some((n) => n.code === code));
    },

    isPerfect: () => run.linked && run.named.length === run.minimum
      && run.named.every(({ state }) => state !== 'hint'),

    // Score of the route in a duel, the lowest winning: tries used beyond the minimum. A lost route
    // is worse than any completed one.
    excess: () => (run.linked ? run.spent - run.minimum : spare + 1),
  };

  function mark(code, state, cost) {
    run.named.push({ code, state });
    run.tries -= cost;
    run.spent += cost;
    if (run.missing().length === 0) {
      run.linked = true;
      run.completed += 1;
      if (run.isPerfect()) run.tries += 1;
    } else if (run.tries <= 0) {
      run.lost = true;
    }
  }

  run.next();
  return run;
}

// "Côte-d'Or" -> ['cote', 'd', 'or']
const toWords = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Searches by name (accents, hyphens and spaces are ignored) or by number. Returns { exact,
// suggestions }, exact being the only possible department or the one with that full name, otherwise
// null.
export function search(departments, input) {
  const text = toWords(input).join('');
  if (!text) return { exact: null, suggestions: [] };
  const byNumber = /^\d/.test(text);
  const suggestions = departments.filter(({ code, name }) => {
    if (byNumber) return code.toLowerCase().startsWith(text);
    const words = toWords(name);
    return words.some((_, i) => words.slice(i).join('').startsWith(text));
  });
  const fullMatch = suggestions.find(({ code, name }) =>
    (byNumber ? code.toLowerCase() : toWords(name).join('')) === text);
  const exact = fullMatch ?? (suggestions.length === 1 ? suggestions[0] : null);
  // The full name first, then those starting with the input.
  const rank = (d) => (d === fullMatch ? 0 : toWords(d.name).join('').startsWith(text) ? 1 : 2);
  suggestions.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'fr'));
  return { exact, suggestions };
}

export function routesText(completed, url) {
  const count = completed > 1 ? `${completed} trajets` : `${completed} trajet`;
  return `Geografix, mode trajet\n🧭 ${count} d'affilée à travers la France. Tu fais mieux ?\n${url}`;
}

// Result of the daily route: its ends, known to all, but not the departments named.
export function dailyRouteText(number, run, names, url) {
  const squares = run.named.map(({ state }) => SQUARES[state]).join('');
  const excess = run.excess();
  let score = excess === 0 ? 'parfait !' : `${excess} en trop`;
  if (run.lost) score = 'perdu';
  return `Geografix, trajet du jour n° ${number}\n${names.get(run.start)} → ${names.get(run.end)}\n${squares} ${score}\n${url}`;
}
