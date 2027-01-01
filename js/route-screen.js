// Route mode screen: map, department input and end of the run.
import { createClock } from './clock.js';
import { drawRouteMap } from './map.js';
import { createRun, routesText, search } from './route.js';
import { isRanked } from './settings.js';
import { share } from './share.js';

const MAX_SUGGESTIONS = 5;
const STATE_LABELS = { good: 'sur la route', detour: 'un détour', far: 'trop loin', hint: 'coup de pouce' };

const $ = (id) => document.getElementById(id);

// app: { departments, showScreen, url, getRecord, saveRecord }
export function createRouteScreen(app) {
  const { departments } = app;
  const names = new Map(departments.map(({ code, name }) => [code, name]));
  const field = $('route-field');
  const list = $('route-suggestions');
  const clock = createClock($('route-clock'));
  let franceMap = null; // drawn on the first run
  let settings = null;  // { borders, spare, seconds }
  let run = null;
  let record = 0;   // before this run
  let suggestions = [];
  let highlighted = -1; // suggestion highlighted with the keyboard

  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const toList = (codes) => codes.map((code) => names.get(code)).join(', ');

  function startRun(newSettings) {
    settings = newSettings;
    run = createRun(departments, { spare: settings.spare });
    record = app.getRecord();
    app.showScreen($('route'));
    franceMap ??= drawRouteMap($('route-map'), departments);
    showRoute();
  }

  function showRoute() {
    const { start, end, minimum, completed } = run;
    $('route-number').textContent = `Trajet ${completed + 1}`;
    $('route-title').replaceChildren(...[start, ' → ', end].map((element) => {
      if (!names.has(element)) return element;
      const name = document.createElement('span'); // avoids splitting a compound name
      name.textContent = names.get(element);
      return name;
    }));
    announce(`Par où passer ? ${minimum} départements au minimum.`);
    franceMap.prepare(start, end);
    $('route-map').classList.toggle('no-borders', !settings.borders);
    clearField();
    renderStatus();
    // On phones, the keyboard would hide the map before the player has seen it.
    const touch = window.matchMedia('(pointer: coarse)').matches;
    (touch ? $('route-title') : field).focus({ preventScroll: true });
    clock.start(settings.seconds, timeUp);
  }

  function announce(text, state = '') {
    $('route-message').textContent = text;
    $('route-message').dataset.state = state;
  }

  // Tries left, departments named and buttons of the moment.
  function renderStatus() {
    const { tries, named, linked, lost } = run;
    $('points').textContent = tries;
    $('unit').textContent = tries > 1 ? ' essais' : ' essai';
    $('route-named').replaceChildren(...named.map(({ code, state }) => {
      const element = document.createElement('li');
      element.textContent = names.get(code);
      element.dataset.state = state;
      element.title = STATE_LABELS[state];
      return element;
    }).reverse());
    $('route-form').hidden = linked || lost;
    $('route-hint').hidden = linked || lost;
    $('route-hint').disabled = !run.canHint();
    $('route-next').hidden = !linked;
    $('route-end').hidden = !lost;
  }

  // --- Input and suggestions ---

  function clearField() {
    field.value = '';
    suggest();
  }

  function suggest() {
    const alreadyNamed = new Set([run.start, run.end, ...run.named.map(({ code }) => code)]);
    const longEnough = field.value.trim().length > 1;
    suggestions = longEnough
      ? search(departments, field.value).suggestions.filter(({ code }) => !alreadyNamed.has(code))
        .slice(0, MAX_SUGGESTIONS)
      : [];
    highlighted = -1;
    list.replaceChildren(...suggestions.map(({ code, name }, i) => {
      const element = document.createElement('li');
      const plate = document.createElement('span');
      element.id = `suggestion-${i}`;
      element.setAttribute('role', 'option');
      plate.className = 'plate';
      plate.textContent = code;
      element.append(plate, name);
      element.addEventListener('click', () => play(code));
      return element;
    }));
    renderHighlight();
  }

  function renderHighlight() {
    list.hidden = suggestions.length === 0;
    field.setAttribute('aria-expanded', !list.hidden);
    [...list.children].forEach((element, i) => element.setAttribute('aria-selected', i === highlighted));
    if (highlighted >= 0) field.setAttribute('aria-activedescendant', `suggestion-${highlighted}`);
    else field.removeAttribute('aria-activedescendant');
  }

  function submit() {
    if (highlighted >= 0) {
      play(suggestions[highlighted].code);
      return;
    }
    if (!field.value.trim()) return;
    const { exact, suggestions: found } = search(departments, field.value);
    if (exact) play(exact.code);
    else announce(found.length > 0 ? 'Plusieurs départements possibles : précisez.' : 'Département inconnu.');
  }

  // --- Flow ---

  function play(code) {
    const name = names.get(code);
    const state = run.guess(code);
    clearField();
    if (state === 'already') announce(`${name} est déjà sur la carte.`);
    else if (state === 'isolated') announce('La Corse ne touche aucun autre département : essai non compté.');
    else place(code, state, `${name} : ${{
      good: 'sur la bonne route !', detour: 'pas loin, mais ça rallonge.', far: 'trop loin de la route.',
    }[state]}`);
  }

  function hint() {
    const code = run.hint();
    clearField();
    place(code, 'hint', `Passez par ce département : ${names.get(code)}.`);
    if (!run.linked && !run.lost) field.focus({ preventScroll: true });
  }

  function place(code, state, message) {
    franceMap.mark(code, state);
    announce(message, state);
    if (run.linked) arrive();
    else if (run.lost) lose();
    renderStatus();
    if (run.linked) $('route-next').focus({ preventScroll: true });
    if (run.lost) $('route-title').focus({ preventScroll: true });
  }

  function timeUp() {
    run.giveUp();
    clearField();
    lose('Temps écoulé !');
    renderStatus();
    $('route-title').focus({ preventScroll: true });
  }

  function arrive() {
    const { named, minimum, completed } = run;
    clock.stop();
    if (isRanked('route', settings)) app.saveRecord(completed);
    franceMap.drawRoute(run.bestRoute());
    if (run.isPerfect()) announce('Trajet parfait ! Un essai gagné.', 'good');
    else if (named.length === minimum) announce('Arrivée, avec un coup de pouce !', 'good');
    else announce(`Arrivée ! ${plural(named.length, 'département')} nommés, ${minimum} suffisaient.`, 'good');
  }

  function lose(reason = 'Plus un seul essai !') {
    const { completed } = run;
    const ranked = isRanked('route', settings);
    clock.stop();
    $('route-map').classList.remove('no-borders'); // the answer, with its borders
    const missing = run.missing();
    missing.forEach((code) => franceMap.mark(code, 'missed'));
    franceMap.drawRoute(run.bestRoute());
    $('route-title').textContent = completed > 0
      ? `${plural(completed, 'trajet')} d'affilée` : reason;
    announce(`${completed > 0 ? `${reason} ` : ''}Il manquait : ${toList(missing)}.`);
    const beaten = ranked && completed > record;
    $('route-record').textContent = beaten ? 'Nouveau record !' : `Record : ${plural(record, 'trajet')}`;
    if (!ranked) $('route-record').textContent = 'Partie libre : ne compte pas pour le record.';
    $('route-record').classList.toggle('new', beaten);
    $('route-share').textContent = 'Partager';
    $('route-share').hidden = completed === 0;
  }

  field.addEventListener('input', suggest);
  field.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') {
      suggestions = [];
      highlighted = -1;
      renderHighlight();
    } else if (step && suggestions.length > 0) {
      e.preventDefault();
      // -1: no suggestion highlighted, back to the input.
      const count = suggestions.length + 1;
      highlighted = ((highlighted + 1 + step + count) % count) - 1;
      renderHighlight();
    }
  });
  // Tapping a suggestion or a button must not close the phone keyboard.
  for (const element of [list, $('route-submit')]) {
    element.addEventListener('mousedown', (e) => e.preventDefault());
  }
  $('route-form').addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });
  $('route-hint').addEventListener('click', hint);
  $('route-next').addEventListener('click', () => {
    run.next();
    showRoute();
  });
  $('route-replay').addEventListener('click', () => startRun(settings));
  $('route-share').addEventListener('click', async () => {
    const result = await share(routesText(run.completed, app.url()));
    if (result === 'copied') $('route-share').textContent = 'Copié !';
  });

  // Height actually visible: it shrinks when the phone keyboard opens.
  const measure = () => document.documentElement.style
    .setProperty('--view', `${Math.round(window.visualViewport.height)}px`);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', measure);
    measure();
  }

  return {
    startRun,
    stop: clock.stop,
    inProgress: () => !run.lost && (run.completed > 0 || run.named.length > 0),
  };
}
