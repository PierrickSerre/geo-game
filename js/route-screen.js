// Route mode screen: map, department input and end of the run.
import { createClock } from './clock.js';
import { createDepartmentField, focusFirst } from './department-field.js';
import { drawRouteMap } from './map.js';
import { createRun, routesText } from './route.js';
import { isRanked } from './settings.js';
import { share } from './share.js';

const STATE_LABELS = { good: 'sur la route', detour: 'un détour', far: 'trop loin', hint: 'coup de pouce' };

const $ = (id) => document.getElementById(id);

// app: { departments, showScreen, url, getRecord, saveRecord }
export function createRouteScreen(app) {
  const { departments } = app;
  const names = new Map(departments.map(({ code, name }) => [code, name]));
  const clock = createClock($('route-clock'));
  let franceMap = null; // drawn on the first run
  let settings = null;  // { borders, spare, seconds }
  let run = null;
  let record = 0;   // before this run

  const field = createDepartmentField($('route-form'), departments, {
    isNamed: (code) => code === run.start || code === run.end || run.named.some((n) => n.code === code),
    onPick: play,
    onUnknown: (message) => announce(message),
  });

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
    field.clear();
    renderStatus();
    focusFirst(field, $('route-title'));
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

  // --- Flow ---

  function play(code) {
    const name = names.get(code);
    const state = run.guess(code);
    field.clear();
    if (state === 'already') announce(`${name} est déjà sur la carte.`);
    else if (state === 'isolated') announce('La Corse ne touche aucun autre département : essai non compté.');
    else place(code, state, `${name} : ${{
      good: 'sur la bonne route !', detour: 'pas loin, mais ça rallonge.', far: 'trop loin de la route.',
    }[state]}`);
  }

  function hint() {
    const code = run.hint();
    field.clear();
    place(code, 'hint', `Passez par ce département : ${names.get(code)}.`);
    if (!run.linked && !run.lost) field.focus();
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
    field.clear();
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
