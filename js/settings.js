// Settings of the modes, and preferences. Each one lists its [value, label] pairs; "base" is the value used for
// records, so that every record is earned under the same rules.

const KEY = 'geografix.settings';

const SOLO = {
  draw: {
    // No base value: each choice has its own record.
    preview: { label: 'Aperçu', options: [[0, 'Sans'], [3, '3 s']] },
    rounds: { label: 'Départements', options: [[3, '3'], [5, '5'], [10, '10']], base: 5 },
    seconds: { label: 'Chrono', options: [[0, 'Sans'], [15, '15 s'], [5, '5 s']], base: 0 },
  },
  route: {
    // Departments to cross on the first route; the next ones are longer.
    steps: { label: 'Distance', options: [[2, 'Courte'], [4, 'Moyenne'], [6, 'Longue']], base: 2 },
    borders: { label: 'Frontières', options: [[1, 'Visibles'], [0, 'Cachées']], base: 1 },
    spare: { label: "Essais d'avance", options: [[2, '2'], [4, '4'], [8, '8']], base: 4 },
    seconds: { label: 'Chrono', options: [[0, 'Sans'], [90, '90 s'], [45, '45 s']], base: 0 },
  },
  mystery: {
    borders: { label: 'Frontières', options: [[1, 'Visibles'], [0, 'Cachées']], base: 1 },
    arrows: { label: 'Direction', options: [[1, 'Avec'], [0, 'Sans']], base: 1 },
    tries: { label: 'Essais', options: [[4, '4'], [6, '6'], [10, '10']], base: 6 },
  },
};

// A duel has its own choices, so that they do not change the solo games. Its number of rounds is
// fixed (see duel.js).
export const SETTINGS = {
  ...SOLO,
  'duel': { mode: { label: 'Mode', options: [['draw', 'Dessin'], ['route', 'Trajet'], ['mystery', 'Mystère']] } },
  'duel-draw': { preview: SOLO.draw.preview, seconds: SOLO.draw.seconds },
  'duel-route': { ...SOLO.route, steps: { ...SOLO.route.steps, base: 4 } }, // only 3 routes to get going
  'duel-mystery': SOLO.mystery,
  // Preferences, for the whole game
  'app': {
    sound: { label: 'Sons', options: [[1, 'Avec'], [0, 'Sans']] },
    vibration: { label: 'Vibrations', options: [[1, 'Avec'], [0, 'Sans']] },
    motion: { label: 'Animations', options: [[1, 'Avec'], [0, 'Réduites']] },
  },
};

const defaultOf = ({ base, options }) => base ?? options[0][0];

// Keeps only known values: the stored content may be damaged or outdated.
function sanitize(raw) {
  const data = Object.fromEntries(Object.entries(SETTINGS).map(([mode, definitions]) => [
    mode,
    Object.fromEntries(Object.entries(definitions).map(([name, definition]) => {
      const value = raw?.[mode]?.[name];
      const known = definition.options.some(([option]) => option === value);
      return [name, known ? value : defaultOf(definition)];
    })),
  ]));
  // Modes whose demo was shown.
  data.seen = Object.keys(SOLO).filter((mode) => Array.isArray(raw?.seen) && raw.seen.includes(mode));
  return data;
}

// A game counts for the record only with the base settings.
export function isRanked(mode, values) {
  return Object.entries(SETTINGS[mode])
    .every(([name, { base }]) => base === undefined || values[name] === base);
}

// Settings of the daily mystery, the same for everyone.
export const baseSettings = (mode) => sanitize(null)[mode];

export function createSettings(storage) {
  let data = sanitize(null);

  function read() {
    try {
      data = sanitize(JSON.parse((storage ?? window.localStorage).getItem(KEY)));
    } catch {
      // Storage blocked or unreadable: keep the data in memory.
    }
    return data;
  }

  function write(next) {
    data = sanitize(next);
    try {
      (storage ?? window.localStorage).setItem(KEY, JSON.stringify(data));
    } catch {
      // Too bad: it will only last for this visit.
    }
  }

  return {
    get: (mode) => ({ ...read()[mode] }),
    set(mode, name, value) {
      const next = read();
      next[mode][name] = value;
      write(next);
    },
    isSeen: (mode) => read().seen.includes(mode),
    markSeen(mode) {
      const next = read();
      write({ ...next, seen: [...next.seen, mode] });
    },
  };
}
