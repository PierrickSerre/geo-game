// Daily challenge: each date gives everyone the same departments, without a server. Pure functions,
// no access to the page.
import { pickRoutes } from './route.js';
import { level } from './score.js';

const DAY = 24 * 60 * 60 * 1000;
const FIRST_DAY = Date.UTC(2027, 0, 1); // challenge no. 1
const ROUTE_SEED = 2000; // other picks than the drawings and the mystery
// Departments to cross, from Monday to Sunday.
const ROUTE_STEPS = [3, 3, 4, 4, 5, 5, 6];
const SQUARES = { high: '🟩', medium: '🟨', low: '🟥' };

// Challenge number, from the player's local date. Date.UTC avoids shifts caused by daylight saving
// time.
export function dailyNumber(date = new Date()) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day - FIRST_DAY) / DAY) + 1;
}

// seed: another series of picks, for another challenge. Departments are shuffled, then dealt day after day like a deck of cards: none comes back before
// the deck runs out. Careful: changing this function changes every player's challenges.
export function pickDaily(departments, number, count, seed = 0) {
  const daysPerDeck = Math.floor(departments.length / count);
  const deck = Math.floor((number - 1) / daysPerDeck);
  const rank = (number - 1) - deck * daysPerDeck;
  const random = createRandom(seed + deck);
  const shuffled = [...departments];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(rank * count, (rank + 1) * count);
}

// Daily route, as [start, end]: longer and longer during the week. Same warning as above.
export function pickDailyRoute(departments, number) {
  const weekday = (((number + 3) % 7) + 7) % 7; // challenge no. 1 was a Friday
  return pickRoutes(departments, [ROUTE_STEPS[weekday]], createRandom(ROUTE_SEED + number))[0];
}

// "mulberry32" pseudo-random generator: the same seed always gives the same sequence, in every
// browser (unlike Math.random).
function createRandom(seed) {
  let a = (seed * 0x9e3779b1) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Time left before the next challenge, at midnight: "5 h 12" or "8 min".
export function timeLeft(date = new Date()) {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const minutes = Math.ceil((midnight - date) / 60000);
  const hours = Math.floor(minutes / 60);
  // \u00a0: non-breaking space, so the duration is never split across lines.
  return hours > 0
    ? `${hours}\u00a0h\u00a0${String(minutes % 60).padStart(2, '0')}`
    : `${minutes}\u00a0min`;
}

// Result to send, without naming the departments so nothing is given away.
export function shareText(title, scores, url) {
  const total = scores.reduce((sum, score) => sum + score, 0);
  const squares = scores.map((score) => SQUARES[level(score)]).join('');
  return `Geografix, ${title}\n${squares} ${total}/${scores.length * 100}\n${url}`;
}
