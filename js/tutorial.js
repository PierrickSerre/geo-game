// How to play: a short animated demo of each mode, shown before the first game and from the page of
// the mode.
import { animate, prefersReducedMotion } from './animation.js';
import { imitate, thumbnail, toPath } from './art.js';
import { setUpWindow } from './dialog.js';
import { fitToFrame } from './geo.js';
import { drawRouteMap } from './map.js';
import { createMystery, DIRECTIONS } from './mystery.js';
import { findNeighbors, shortestPath } from './route.js';
import { compare, level } from './score.js';
import { make } from './settings-form.js';

const RULES = {
  draw: {
    title: 'Dessin',
    steps: [
      "Tracez le département demandé, d'un seul trait.",
      'Seule la forme compte, pas la taille. Gardez le nord en haut.',
      'Le vrai contour apparaît : votre dessin est noté sur 100.',
    ],
  },
  route: {
    title: 'Trajet',
    steps: [
      'Deux départements sont à relier.',
      'Nommez un par un ceux à traverser.',
      'Passez au plus court : vos essais sont comptés.',
    ],
  },
  mystery: {
    title: 'Mystère',
    steps: [
      'Un département est caché : proposez un nom.',
      'Chaque essai donne la distance et la direction à suivre.',
      "Plus c'est rouge, plus vous êtes proche !",
    ],
  },
};
const DRAWN = '29';
const ROUTE = ['44', '45'];
const GUESSES = ['35', '51', '82', '43']; // the last one is the mystery
const OPENING = 220; // of the window, in ms
const LOOPS = 3; // then the demo stays on its last image

const $ = (id) => document.getElementById(id);

// settings and progress: to know which modes are new to the player.
export function createTutorial({ departments, settings, progress }) {
  const dialog = $('tutorial');
  let map = null; // drawn once the window is open: texts are measured
  let timer = null;
  let stopDrawing = () => {};
  let start = null; // game to start afterwards

  const find = (code) => departments.find((d) => d.code === code);

  function caption(text, state = '') {
    $('demo-caption').textContent = text;
    $('demo-caption').dataset.state = state;
  }

  // --- Demos: lists of scenes [duration in ms, rule illustrated, what to show] ---

  function drawScenes() {
    const { name, outline } = find(DRAWN);
    const [model] = fitToFrame([outline], 0.14);
    const trace = imitate(outline, 1);
    const { score } = compare(trace, outline);
    const paper = $('demo-draw');
    return [
      [3000, 0, () => {
        paper.innerHTML = thumbnail({ model, trace });
        paper.classList.remove('revealed');
        const line = paper.querySelector('.trace');
        line.classList.add('open');
        caption(name);
        stopDrawing = animate(2400, (done) => {
          const points = trace.slice(0, Math.max(2, Math.ceil(done * trace.length)));
          line.setAttribute('d', toPath(points, done === 1));
          line.classList.toggle('open', done < 1);
        });
      }],
      [1700, 1, () => {}],
      [3200, 2, () => {
        paper.classList.add('revealed');
        caption(`${score} / 100`, level(score));
      }],
    ];
  }

  function routeScenes() {
    const steps = shortestPath(findNeighbors(departments), ...ROUTE);
    const [from, to] = ROUTE.map((code) => find(code).name);
    return [
      [2400, 0, () => {
        map.prepare(...ROUTE);
        caption(`${from} → ${to}`);
      }],
      ...steps.slice(1, -1).map((code) => [1300, 1, () => {
        map.mark(code, 'good');
        caption(find(code).name, 'good');
      }]),
      [3200, 2, () => {
        map.drawRoute(steps);
        caption('Trajet parfait !', 'good');
      }],
    ];
  }

  function mysteryScenes() {
    const game = createMystery(departments)(GUESSES.at(-1), GUESSES.length);
    const guesses = GUESSES.map((code) => game.guess(code));
    return guesses.map(({ code, distance, direction, state }, i) => {
      const found = direction === null;
      const rule = [0, 1, 2, 2][i];
      return [found ? 3200 : 2300, rule, () => {
        if (i === 0) map.clear();
        map.mark(code, state);
        caption(found ? `${find(code).name} : trouvé !` : `${distance} km, direction ${DIRECTIONS[direction]}`, state);
      }];
    });
  }

  const scenesOf = { draw: drawScenes, route: routeScenes, mystery: mysteryScenes };

  function stop() {
    clearTimeout(timer);
    stopDrawing();
  }

  function play(scenes) {
    const rules = [...$('tutorial-steps').children];
    if (prefersReducedMotion()) { // the last image, and all the rules
      for (const [, , show] of scenes) show();
      return;
    }
    let count = 0;
    (function next() {
      if (count === scenes.length * LOOPS) {
        for (const rule of rules) rule.classList.remove('current');
        return;
      }
      const [duration, rule, show] = scenes[count % scenes.length];
      rules.forEach((element, i) => element.classList.toggle('current', i === rule));
      show();
      count += 1;
      timer = setTimeout(next, duration);
    }());
  }

  // onStart: starts the game when the player is ready. Without it, the window only closes.
  function open(mode, onStart = null) {
    const { title, steps } = RULES[mode];
    start = onStart;
    settings.markSeen(mode);
    $('tutorial-title').textContent = title;
    $('tutorial-steps').replaceChildren(...steps.map((text) => make('li', text)));
    $('tutorial-close').textContent = onStart ? "C'est parti !" : 'Compris';
    const onMap = mode !== 'draw';
    $('demo-draw').hidden = onMap;
    $('demo-map').toggleAttribute('hidden', !onMap);
    $('demo-draw').replaceChildren();
    map?.clear();
    caption('');
    stop();
    dialog.showModal();
    // Drawing the map takes a moment: the window appears before.
    timer = setTimeout(() => {
      if (onMap) map ??= drawRouteMap($('demo-map'), departments);
      play(scenesOf[mode]());
    }, OPENING);
  }

  // Closed in any other way, the window leads back to the page.
  $('tutorial-close').addEventListener('click', () => {
    const onStart = start;
    start = null;
    dialog.close();
    onStart?.();
  });
  setUpWindow(dialog);
  dialog.addEventListener('close', () => {
    if (!dialog.open) stop();
  });
  for (const button of document.querySelectorAll('[data-help]')) {
    button.addEventListener('click', () => open(button.dataset.help));
  }

  return {
    // Shows the demo before the very first game of a mode, then starts the game.
    before(mode, onStart) {
      if (settings.isSeen(mode) || progress.hasPlayed(mode)) onStart();
      else open(mode, onStart);
    },
  };
}
