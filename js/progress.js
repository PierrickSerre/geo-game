// Player progress: record and best score per department for each mode, daily challenge progress and
// route mode record. Everything stays in the browser (localStorage).

const KEY = 'geografix.progress';
const OLD_KEY = 'geo-game.progression'; // same content, with French names
export const MODES = ['classic', 'easy'];
const DAILY_ROUNDS = 5;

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
    clear() {
      data = sanitize(null);
      write();
    },
  };
}
