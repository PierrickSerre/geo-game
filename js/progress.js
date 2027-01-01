// Player progress: record and best score per department for each mode, daily challenge and daily
// mystery progress, route and mystery records, profile. Everything stays in the browser
// (localStorage).

const KEY = 'geografix.progress';
const OLD_KEY = 'geo-game.progression'; // same content, with French names
export const MODES = ['classic', 'easy'];
const DAILY_ROUNDS = 5;
export const MYSTERY_TRIES = 6; // daily mystery

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null; // storage forbidden by the browser
  }
}

const isScore = (value, maximum) => Number.isInteger(value) && value >= 0 && value <= maximum;

// Keeps only what is valid: the stored content may be damaged or outdated.
function sanitize(raw) {
  const data = { lastMode: MODES.includes(raw?.lastMode) ? raw.lastMode : MODES[0] };
  for (const mode of MODES) {
    const { record, scores } = raw?.[mode] ?? {};
    data[mode] = {
      record: isScore(record, 500) ? record : null,
      scores: Object.fromEntries(Object.entries(scores ?? {}).filter(([, s]) => isScore(s, 100))),
    };
  }
  data.daily = sanitizeDaily(raw?.daily);
  data.routes = isScore(raw?.routes, 10000) ? raw.routes : 0; // record: routes in a row
  data.mystery = sanitizeMystery(raw?.mystery);
  data.profile = sanitizeProfile(raw?.profile);
  return data;
}

// Progress saved before the code was translated to English.
function convertOld(old) {
  const { numero, resultats, dernierFini, serie } = old?.defi ?? {};
  return {
    lastMode: { classique: 'classic', facile: 'easy' }[old?.dernierMode],
    classic: old?.classique,
    easy: old?.facile,
    daily: { number: numero, results: resultats, lastCompleted: dernierFini, streak: serie },
    routes: old?.trajets,
  };
}

// daily: { number, results: [{ score, trace }], lastCompleted, streak }
function sanitizeDaily(raw) {
  const integer = (value) => (Number.isInteger(value) ? value : null);
  const results = Array.isArray(raw?.results) ? raw.results : [];
  const valid = results.length <= DAILY_ROUNDS && results.every((r) =>
    isScore(r?.score, 100) && Array.isArray(r.trace) && r.trace.length > 2
    && r.trace.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)));
  return {
    number: integer(raw?.number),
    results: valid ? results : [],
    lastCompleted: integer(raw?.lastCompleted),
    streak: integer(raw?.streak) ?? 0,
  };
}

// mystery: { record, number, guesses: [codes], lastPlayed, streak }, record being the number of
// mysteries found in a row in free play, and the rest about the daily mystery.
function sanitizeMystery(raw) {
  const integer = (value) => (Number.isInteger(value) ? value : null);
  const guesses = Array.isArray(raw?.guesses) ? raw.guesses : [];
  const valid = guesses.length <= MYSTERY_TRIES && guesses.every((code) => /^\d[\dAB]$/.test(code));
  return {
    record: isScore(raw?.record, 10000) ? raw.record : 0,
    number: integer(raw?.number),
    guesses: valid ? guesses : [],
    lastPlayed: integer(raw?.lastPlayed),
    streak: integer(raw?.streak) ?? 0,
  };
}

// profile: see profile.js, which creates it. null before that.
function sanitizeProfile(raw) {
  const isCount = (value) => isScore(value, 1e9);
  if (!isCount(raw?.xp)) return null;
  const counters = ['perfectRoutes', 'quickMysteries', 'duels', 'victories', 'bestStreak'];
  return {
    xp: raw.xp,
    ...Object.fromEntries(counters.map((name) => [name, isCount(raw[name]) ? raw[name] : 0])),
    badges: Array.isArray(raw.badges) ? raw.badges.filter((id) => typeof id === 'string') : [],
    avatar: /^\d[\dAB]$/.test(raw.avatar) ? raw.avatar : null,
  };
}

export function createProgress(storage = browserStorage()) {
  let data = sanitize(null); // used alone when storage is unavailable

  // Read again every time: the game may be open in another tab.
  function read() {
    try {
      const text = storage?.getItem(KEY);
      if (text) data = sanitize(JSON.parse(text));
      else if (storage) data = sanitize(convertOld(JSON.parse(storage.getItem(OLD_KEY))));
    } catch {
      // Unreadable content or blocked storage: keep the data in memory.
    }
    return data;
  }

  function write() {
    try {
      storage?.setItem(KEY, JSON.stringify(data));
    } catch {
      // Storage full or blocked: progress will last for this visit only.
      storage = null;
    }
  }

  return {
    read,
    // Returns the previous best score of the department, or null.
    saveRound(mode, code, score) {
      const { scores } = read()[mode];
      const previous = scores[code] ?? null;
      scores[code] = Math.max(score, previous ?? 0);
      data.lastMode = mode;
      write();
      return previous;
    },
    // Returns the previous record, or null.
    saveGame(mode, total) {
      const modeProgress = read()[mode];
      const previous = modeProgress.record;
      modeProgress.record = Math.max(total, previous ?? 0);
      write();
      return previous;
    },
    // Progress of the given challenge: rounds already played and current daily streak.
    getDaily(number) {
      const { daily } = read();
      const inStreak = daily.lastCompleted === number || daily.lastCompleted === number - 1;
      return {
        results: daily.number === number ? daily.results : [],
        streak: inStreak ? daily.streak : 0,
      };
    },
    // Adds a round to the challenge. The streak grows once it is finished.
    saveDaily(number, result) {
      const { daily } = read();
      if (daily.number !== number) Object.assign(daily, { number, results: [] });
      if (daily.results.length >= DAILY_ROUNDS) return; // already finished in another tab
      daily.results.push(result);
      if (daily.results.length === DAILY_ROUNDS) {
        daily.streak = daily.lastCompleted === number - 1 ? daily.streak + 1 : 1;
        daily.lastCompleted = number;
      }
      write();
    },
    saveRoutes(count) {
      const { routes } = read();
      data.routes = Math.max(routes, count);
      write();
    },
    saveMysteries(count) {
      const { mystery } = read();
      mystery.record = Math.max(mystery.record, count);
      write();
    },
    // Progress of the given daily mystery: guesses already made and days found in a row.
    getMystery(number) {
      const { mystery } = read();
      const inStreak = mystery.lastPlayed === number || mystery.lastPlayed === number - 1;
      return {
        guesses: mystery.number === number ? mystery.guesses : [],
        streak: inStreak ? mystery.streak : 0,
      };
    },
    // Adds a guess to the daily mystery. The streak grows once it is found, and stops if it is lost.
    saveMystery(number, code, { found, lost }) {
      const { mystery } = read();
      if (mystery.number !== number) Object.assign(mystery, { number, guesses: [] });
      if (mystery.lastPlayed === number) return; // already finished in another tab
      mystery.guesses.push(code);
      if (found || lost) {
        const previous = mystery.lastPlayed === number - 1 ? mystery.streak : 0;
        mystery.streak = found ? previous + 1 : 0;
        mystery.lastPlayed = number;
      }
      write();
    },
    saveProfile(profile) {
      read().profile = profile;
      write();
    },
    // mode: 'draw', 'route' or 'mystery', wherever it was played.
    hasPlayed(mode) {
      const { classic, easy, routes, mystery } = read();
      if (mode === 'route') return routes > 0;
      if (mode === 'mystery') return mystery.record > 0 || mystery.guesses.length > 0 || mystery.lastPlayed !== null;
      return [classic, easy].some(({ scores }) => Object.keys(scores).length > 0);
    },
    clear() {
      data = sanitize(null);
      write();
    },
  };
}
