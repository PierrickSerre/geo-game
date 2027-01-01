// Mystery mode rules: find a hidden department. Each guess gives its distance to the mystery, the
// direction to follow and how close it is. Pure functions, no access to the page.
import { findNeighbors } from './route.js';

const EARTH_RADIUS = 6371; // in km
const RADIANS = Math.PI / 180;
// States of a guess, from closest to farthest: [maximum distance in km, state, emoji].
const HEAT = [
  [0, 'found', '🟩'],
  [150, 'hot', '🟥'],
  [300, 'warm', '🟧'],
  [500, 'cool', '🟨'],
  [Infinity, 'cold', '🟦'],
];
export const DIRECTIONS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];

const heatOf = (distance) => HEAT.find(([maximum]) => distance <= maximum);

// Center of gravity of an outline, in [longitude, latitude].
export function centerOf(ring) {
  const [x0, y0] = ring[0]; // local origin, to limit rounding errors
  let [area, sumX, sumY] = [0, 0, 0];
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length];
    const cross = (ax - x0) * (by - y0) - (bx - x0) * (ay - y0);
    area += cross;
    sumX += cross * (ax + bx - 2 * x0);
    sumY += cross * (ay + by - 2 * y0);
  });
  return [x0 + sumX / (3 * area), y0 + sumY / (3 * area)];
}

// Distance between two [longitude, latitude] points, in km (haversine formula).
export function distanceBetween([lonA, latA], [lonB, latB]) {
  const h = Math.sin(((latB - latA) * RADIANS) / 2) ** 2
    + Math.cos(latA * RADIANS) * Math.cos(latB * RADIANS)
    * Math.sin(((lonB - lonA) * RADIANS) / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(h));
}

// Index in DIRECTIONS of the way from a to b.
export function directionBetween([lonA, latA], [lonB, latB]) {
  const east = (lonB - lonA) * Math.cos(((latA + latB) / 2) * RADIANS);
  const angle = Math.atan2(east, latB - latA); // 0 = north, clockwise
  return (Math.round(angle / (Math.PI / 4)) + 8) % 8;
}

// Returns a function starting a game: play(target, tries), target being a code.
export function createMystery(departments) {
  const centers = new Map(departments.map(({ code, ring }) => [code, centerOf(ring)]));
  const neighbors = findNeighbors(departments);
  const points = [...centers.values()];
  const farthest = Math.max(...points.flatMap((a) => points.map((b) => distanceBetween(a, b))));

  return function play(target, tries) {
    const game = {
      target,
      tries,
      // [{ code, distance, direction, proximity, state, neighbor }]: whole km, index in DIRECTIONS
      // (null once found), percentage, name of the heat, shared border with the mystery.
      guesses: [],
      left: () => tries - game.guesses.length,
      isFound: () => game.guesses.at(-1)?.code === target,
      isLost: () => !game.isFound() && game.left() === 0,
      // Score in a duel, the lowest winning: a lost mystery is worse than any found one.
      score: () => (game.isFound() ? game.guesses.length : tries + 1),

      // Returns the new guess, or null if it was already made.
      guess(code) {
        if (game.guesses.some((g) => g.code === code)) return null;
        const [from, to] = [centers.get(code), centers.get(target)];
        const found = code === target;
        const distance = found ? 0 : Math.max(1, Math.round(distanceBetween(from, to)));
        const guess = {
          code,
          distance,
          direction: found ? null : directionBetween(from, to),
          // 100 % is for the mystery itself.
          proximity: found ? 100 : Math.min(99, Math.round(100 * (1 - distance / farthest))),
          state: heatOf(distance)[1],
          neighbor: neighbors.get(target).has(code),
        };
        game.guesses.push(guess);
        return guess;
      },
    };
    return game;
  };
}

// Result of the daily mystery, without naming anything.
export function mysteryText(number, game, url) {
  const squares = game.guesses.map(({ distance }) => heatOf(distance)[2]).join('');
  const score = game.isFound() ? game.guesses.length : 'X';
  return `Geografix, mystère n° ${number}\n${squares} ${score}/${game.tries}\n${url}`;
}

export function mysteriesText(completed, url) {
  const count = completed > 1 ? `${completed} départements mystères` : `${completed} département mystère`;
  return `Geografix, mode mystère\n🔍 ${count} d'affilée. Tu fais mieux ?\n${url}`;
}
