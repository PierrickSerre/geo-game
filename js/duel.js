// Duel by link: the whole duel (departments, settings, scores and drawings) fits in the URL, without
// a server. Pure functions, except the store at the end of the file.
import { fitToFrame } from './geo.js';
import { level, resample } from './score.js';
import { baseSettings, SETTINGS } from './settings.js';

const VERSION = 2;
const POINT_COUNT = 48; // per drawing: faithful enough, and the link stays short
const NICKNAME_LENGTH = 12;
const ISOLATED = ['2A', '2B']; // no route can reach them

// Rules and texts of each mode. lowest: the lowest total wins. The order is part of the links.
export const DUEL_MODES = {
  draw: {
    name: 'Dessin',
    rounds: 5,
    lowest: false,
    rule: 'Le meilleur total gagne.',
    start: 'Dessinez 5 départements, puis envoyez le lien : votre ami dessinera les mêmes.',
    accept: 'Dessinez les mêmes 5 départements. Après chaque dessin, vous verrez le sien.',
    sent: 'Envoyez-lui le lien : il dessinera les mêmes départements, puis vous renverra le résultat.',
    unit: () => 'pts',
    brag: (total) => `J'ai fait ${total}/500 en dessinant 5 départements de mémoire.`,
  },
  route: {
    name: 'Trajet',
    rounds: 3,
    lowest: true,
    rule: 'Le moins de départements en trop gagne.',
    start: 'Jouez 3 trajets, puis envoyez le lien : votre ami aura les mêmes.',
    accept: 'Jouez les mêmes 3 trajets. Après chacun, vous verrez le sien.',
    sent: 'Envoyez-lui le lien : il jouera les mêmes trajets, puis vous renverra le résultat.',
    unit: () => 'en trop',
    brag: (total) => `3 trajets à travers la France, ${total} département${total > 1 ? 's' : ''} en trop.`,
  },
  mystery: {
    name: 'Mystère',
    rounds: 3,
    lowest: true,
    rule: "Le moins d'essais gagne.",
    start: 'Cherchez 3 départements cachés, puis envoyez le lien : votre ami aura les mêmes.',
    accept: 'Cherchez les mêmes 3 départements cachés. Après chacun, vous verrez ses essais.',
    sent: 'Envoyez-lui le lien : il cherchera les mêmes départements, puis vous renverra le résultat.',
    unit: (count) => (count > 1 ? 'essais' : 'essai'),
    brag: (total) => `3 départements mystères, ${total} essais.`,
  },
};
const MODE_NAMES = Object.keys(DUEL_MODES);

// "3 en trop"
export const withUnit = (mode, score) => `${score} ${DUEL_MODES[mode].unit(score)}`;

// Positive if score a beats score b, negative if it loses, 0 for a tie.
export const compareScores = (mode, a, b) => (DUEL_MODES[mode].lowest ? b - a : a - b);

// Level of a round, which sets its color.
export function roundLevel(mode, score, settings) {
  if (mode === 'draw') return level(score);
  const allowed = mode === 'route' ? settings.spare : settings.tries;
  if (score > allowed) return 'low'; // lost
  return score <= (mode === 'route' ? 0 : allowed / 2) ? 'high' : 'medium';
}

// "Gagné, 80 à 60", or "Gagné : 1 en trop contre 3" when the lowest score wins.
export function roundVerdict(mode, score, rivalScore) {
  const result = compareScores(mode, score, rivalScore);
  if (mode === 'draw') {
    if (result === 0) return `Égalité, ${score} partout`;
    return `${result > 0 ? 'Gagné' : 'Perdu'}, ${score} à ${rivalScore}`;
  }
  if (result === 0) return `Égalité : ${withUnit(mode, score)} partout`;
  return `${result > 0 ? 'Gagné' : 'Perdu'} : ${withUnit(mode, score)} contre ${rivalScore}`;
}

// Removes invisible characters and truncates without breaking an emoji.
export function cleanNickname(text) {
  const clean = String(text).replace(/[\p{C}\s]+/gu, ' ').trim();
  return [...clean].slice(0, NICKNAME_LENGTH).join('').trim();
}

// duel: { mode, settings, picks, players: [{ nickname, rounds }] }. One player: a challenge to take
// up. Two players: a finished duel. picks: codes, or [start, end] pairs for routes. rounds: [{ score,
// trace }] for drawings, trace being null when time was up; otherwise [{ score, codes }], codes being
// the departments named. codes: every department code, always in the same order.
export function encodeDuel({ mode, settings, picks, players }, codes) {
  const indexOf = (code) => codes.indexOf(code);
  const bytes = [
    VERSION,
    MODE_NAMES.indexOf(mode),
    ...Object.keys(SETTINGS[`duel-${mode}`]).map((name) => settings[name]),
    ...picks.flat().map(indexOf),
    players.length,
  ];
  for (const { nickname, rounds } of players) {
    const name = new TextEncoder().encode(cleanNickname(nickname));
    bytes.push(name.length, ...name);
    for (const round of rounds) {
      bytes.push(round.score);
      if (mode !== 'draw') {
        bytes.push(round.codes.length, ...round.codes.map(indexOf));
      } else if (round.trace) {
        const [points] = fitToFrame([resample(round.trace, POINT_COUNT)], 0);
        bytes.push(1, ...points.flat().map((v) => Math.round(v * 255)));
      } else {
        bytes.push(0);
      }
    }
  }
  bytes.push(...checksum(bytes));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

// Returns the duel, or null if the link is incomplete or damaged. Links of the first version, with
// drawings only, still work.
export function decodeDuel(text, codes) {
  let bytes;
  try {
    const raw = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    bytes = Array.from(raw, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const sum = bytes.splice(-2);
  const version = bytes[0];
  if (![1, VERSION].includes(version) || `${sum}` !== `${checksum(bytes)}`) return null;

  let position = 1;
  const read = (count) => bytes.slice(position, position += count);
  const mode = version === 1 ? 'draw' : MODE_NAMES[read(1)[0]];
  if (!mode) return null;
  const settings = baseSettings(`duel-${mode}`);
  if (version > 1) {
    for (const [name, { options }] of Object.entries(SETTINGS[`duel-${mode}`])) {
      [settings[name]] = read(1);
      if (!options.some(([value]) => value === settings[name])) return null;
    }
  }

  const { rounds: roundCount } = DUEL_MODES[mode];
  const picks = [];
  for (let i = 0; i < roundCount; i++) {
    const pick = read(mode === 'route' ? 2 : 1).map((index) => codes[index]);
    if (pick.length === 0 || pick.includes(undefined)) return null;
    if (mode === 'route' && (pick[0] === pick[1] || pick.some((code) => ISOLATED.includes(code)))) return null;
    picks.push(mode === 'route' ? pick : pick[0]);
  }
  if (mode !== 'route' && new Set(picks).size !== roundCount) return null;

  function readDrawing() {
    const [score] = read(1);
    const drawn = version === 1 || read(1)[0] === 1;
    if (!(score <= 100)) return null;
    if (!drawn) return { score, trace: null };
    const values = read(2 * POINT_COUNT);
    if (values.length !== 2 * POINT_COUNT) return null;
    if (Math.max(...values) - Math.min(...values) < 50) return null; // drawing with no extent
    return {
      score,
      trace: Array.from({ length: POINT_COUNT }, (_, i) => [values[2 * i] / 255, values[2 * i + 1] / 255]),
    };
  }

  function readNamed() {
    const [score, count] = read(2);
    const named = read(count).map((index) => codes[index]);
    const allowed = mode === 'route' ? settings.spare : settings.tries;
    if (!(score <= allowed + 1) || named.length !== count || named.includes(undefined)) return null;
    return { score, codes: named };
  }

  const [playerCount] = read(1);
  if (playerCount !== 1 && playerCount !== 2) return null;
  const players = [];
  for (let j = 0; j < playerCount; j++) {
    const [size] = read(1);
    const nickname = cleanNickname(new TextDecoder().decode(new Uint8Array(read(size)))) || 'Anonyme';
    const rounds = [];
    for (let i = 0; i < roundCount; i++) {
      const round = mode === 'draw' ? readDrawing() : readNamed();
      if (!round) return null;
      rounds.push(round);
    }
    players.push({ nickname, rounds });
  }
  return position === bytes.length ? { mode, settings, picks, players } : null;
}

// Fletcher checksum: detects a link that was cut or badly copied.
function checksum(bytes) {
  let a = 0;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 255;
    b = (b + a) % 255;
  }
  return [a, b];
}

export const duelTotal = ({ rounds }) => rounds.reduce((sum, { score }) => sum + score, 0);

export function challengeText(mode, player, url) {
  return `Je te défie sur Geografix ! ${DUEL_MODES[mode].brag(duelTotal(player))} À toi :\n${url}`;
}

export function resultText({ mode, settings, players: [a, b] }, url) {
  const squares = { high: '🟩', medium: '🟨', low: '🟥' };
  const total = (player) => (mode === 'draw' ? duelTotal(player) : withUnit(mode, duelTotal(player)));
  const line = (player) => [
    player.rounds.map(({ score }) => squares[roundLevel(mode, score, settings)]).join(''),
    total(player),
    player.nickname,
  ].join(' ');
  const [first, second] = compareScores(mode, duelTotal(b), duelTotal(a)) > 0 ? [b, a] : [a, b];
  const title = mode === 'draw' ? 'Duel Geografix' : `Duel Geografix, ${DUEL_MODES[mode].name.toLowerCase()}`;
  return `${title}\n${line(first)}\n${line(second)}\n${url}`;
}

// What identifies the duel sent by a player: the result they get back holds the same picks and scores.
export const sentKey = ({ mode, picks, players: [{ nickname, rounds }] }) =>
  [mode, picks.join(), cleanNickname(nickname), rounds.map(({ score }) => score).join()].join('|');

// Keeps the nickname and the duels already played: opening a link again then shows the result,
// instead of allowing a second try. Keeps those sent too, to recognize their result.
const KEY = 'geografix.duels';
const OLD_KEY = 'geo-game.duels'; // same content, with French names
const MAX_DUELS = 20;
const duelKey = (link) => link.slice(-32);

export function createDuelStore(storage) {
  let data = { nickname: '', played: [], sent: [] }; // played: [[key, result link], ...]; sent: [key, ...]

  function read() {
    try {
      const source = storage ?? window.localStorage;
      const old = JSON.parse(source.getItem(OLD_KEY));
      const raw = JSON.parse(source.getItem(KEY)) ?? (old && { nickname: old.pseudo, played: old.joues });
      if (raw) {
        data = {
          nickname: cleanNickname(raw.nickname ?? ''),
          played: Array.isArray(raw.played) ? raw.played.filter(Array.isArray) : [],
          sent: Array.isArray(raw.sent) ? raw.sent : [],
        };
      }
    } catch {
      // Storage blocked or unreadable: keep the data in memory.
    }
    return data;
  }

  function write() {
    try {
      (storage ?? window.localStorage).setItem(KEY, JSON.stringify(data));
    } catch {
      // Too bad: it will only last for this visit.
    }
  }

  return {
    getNickname: () => read().nickname,
    saveNickname(nickname) {
      read().nickname = nickname;
      write();
    },
    getResult: (link) => read().played.find(([key]) => key === duelKey(link))?.[1] ?? null,
    saveResult(link, result) {
      read().played.push([duelKey(link), result]);
      data.played = data.played.slice(-MAX_DUELS);
      write();
    },
    saveSent(duel) {
      read().sent.push(sentKey(duel));
      data.sent = data.sent.slice(-MAX_DUELS);
      write();
    },
    // True once per duel sent: when its result comes back.
    takeSent(duel) {
      const index = read().sent.indexOf(sentKey(duel));
      if (index < 0) return false;
      data.sent.splice(index, 1);
      write();
      return true;
    },
  };
}
