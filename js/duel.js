// Duel by link: the whole duel (departments, scores and drawings) fits in the URL, without a
// server. Pure functions, except the store at the end of the file.
import { fitToFrame } from './geo.js';
import { level, resample } from './score.js';

const VERSION = 1;
const ROUND_COUNT = 5;
const POINT_COUNT = 48; // per drawing: faithful enough, and the link stays short
const NICKNAME_LENGTH = 12;

// Removes invisible characters and truncates without breaking an emoji.
export function cleanNickname(text) {
  const clean = String(text).replace(/[\p{C}\s]+/gu, ' ').trim();
  return [...clean].slice(0, NICKNAME_LENGTH).join('').trim();
}

// duel: { picks: [code, ...], players: [{ nickname, rounds: [{ score, trace }] }] } One player: a
// challenge to take up. Two players: a finished duel. codes: every department code, always in the
// same order.
export function encodeDuel({ picks, players }, codes) {
  const bytes = [VERSION, ...picks.map((code) => codes.indexOf(code)), players.length];
  for (const { nickname, rounds } of players) {
    const name = new TextEncoder().encode(cleanNickname(nickname));
    bytes.push(name.length, ...name);
    for (const { score, trace } of rounds) {
      const [points] = fitToFrame([resample(trace, POINT_COUNT)], 0);
      bytes.push(score, ...points.flat().map((v) => Math.round(v * 255)));
    }
  }
  bytes.push(...checksum(bytes));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

// Returns the duel, or null if the link is incomplete or damaged.
export function decodeDuel(text, codes) {
  let bytes;
  try {
    const raw = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    bytes = Array.from(raw, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const sum = bytes.splice(-2);
  if (bytes[0] !== VERSION || `${sum}` !== `${checksum(bytes)}`) return null;

  let position = 1;
  const read = (count) => bytes.slice(position, position += count);
  const picks = read(ROUND_COUNT).map((i) => codes[i]);
  const [playerCount] = read(1);
  if (picks.includes(undefined) || new Set(picks).size !== ROUND_COUNT) return null;
  if (playerCount !== 1 && playerCount !== 2) return null;

  const players = [];
  for (let j = 0; j < playerCount; j++) {
    const [size] = read(1);
    const nickname = cleanNickname(new TextDecoder().decode(new Uint8Array(read(size)))) || 'Anonyme';
    const rounds = [];
    for (let m = 0; m < ROUND_COUNT; m++) {
      const [score] = read(1);
      const values = read(2 * POINT_COUNT);
      if (!(score <= 100) || values.length !== 2 * POINT_COUNT) return null;
      if (Math.max(...values) - Math.min(...values) < 50) return null; // drawing with no extent
      const trace = Array.from({ length: POINT_COUNT }, (_, i) =>
        [values[2 * i] / 255, values[2 * i + 1] / 255]);
      rounds.push({ score, trace });
    }
    players.push({ nickname, rounds });
  }
  return position === bytes.length ? { picks, players } : null;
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

export function challengeText(player, url) {
  return `Je te défie sur Geografix ! J'ai fait ${duelTotal(player)}/500 en dessinant 5 départements de mémoire. À toi :\n${url}`;
}

export function resultText([a, b], url) {
  const squares = { high: '🟩', medium: '🟨', low: '🟥' };
  const line = (j) => `${j.rounds.map(({ score }) => squares[level(score)]).join('')} ${duelTotal(j)} ${j.nickname}`;
  const [first, second] = duelTotal(b) > duelTotal(a) ? [b, a] : [a, b];
  return `Duel Geografix\n${line(first)}\n${line(second)}\n${url}`;
}

// Keeps the nickname and the duels already played: opening a link again then shows the result,
// instead of allowing a second try.
const KEY = 'geografix.duels';
const OLD_KEY = 'geo-game.duels'; // same content, with French names
const MAX_DUELS = 20;
const duelKey = (link) => link.slice(-32);

export function createDuelStore(storage) {
  let data = { nickname: '', played: [] }; // played: [[key, result link], ...]

  function read() {
    try {
      const source = storage ?? window.localStorage;
      const old = JSON.parse(source.getItem(OLD_KEY));
      const raw = JSON.parse(source.getItem(KEY)) ?? (old && { nickname: old.pseudo, played: old.joues });
      if (raw) {
        data = {
          nickname: cleanNickname(raw.nickname ?? ''),
          played: Array.isArray(raw.played) ? raw.played.filter(Array.isArray) : [],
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
  };
}
