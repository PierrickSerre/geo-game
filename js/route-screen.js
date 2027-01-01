// Route mode screen: map, department input and end of the run.
import { shake, slideIn } from './animation.js';
import { createClock } from './clock.js';
import { celebrate } from './confetti.js';
import { timeLeft } from './daily.js';
import { createDepartmentField, focusFirst } from './department-field.js';
import { drawRouteMap } from './map.js';
import { XP } from './profile.js';
import { showEarned } from './reward.js';
import { showRival } from './rival.js';
import { createRun, dailyRouteText, routesText } from './route.js';
import { isRanked } from './settings.js';
import { share } from './share.js';
import { playSound } from './sound.js';

const AFTER_GUESS = 0.25; // in seconds: the sound of the result follows that of the last guess
const STATE_LABELS = { good: 'sur la route', detour: 'un détour', far: 'trop loin', hint: 'coup de pouce' };

const $ = (id) => document.getElementById(id);

// app: { departments, showScreen, url, progress, profile, pick }, pick(number) giving the daily route.
export function createRouteScreen(app) {
  const { departments, progress } = app;
  const names = new Map(departments.map(({ code, name }) => [code, name]));
  const clock = createClock($('route-clock'));
  let franceMap = null; // drawn on the first run
  let settings = null;  // { steps, borders, spare, seconds }
  let run = null;
  let record = 0;   // before this run
  let number = null; // of the daily route, or null in free play
  // Round of a duel, or null: { pick, settings, title, next, started, rival, onEnd, onNext }. rival:
  // { nickname, codes }, or null until they have played. onEnd({ score, codes }) returns the verdict
  // against them, as { text, lost }, or null.
  let duel = null;

  const field = createDepartmentField($('route-form'), departments, {
    isNamed: (code) => code === run.start || code === run.end || run.named.some((n) => n.code === code),
    onPick: play,
    onUnknown: refuse,
  });

  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const toList = (codes) => codes.map((code) => names.get(code)).join(', ');

  function startRun(newSettings) {
    duel = null;
    number = null;
    app.profile.begin();
    start(newSettings);
  }

  // Starts the daily route, resumes it, or shows its result if it is finished.
  function startDaily(dailyNumber, dailySettings) {
    duel = null;
    number = dailyNumber;
    app.profile.begin();
    start(dailySettings, app.pick(number));
    for (const { code, hint: given } of progress.getDailyRoute(number).guesses) {
      if (given) run.hint();
      else run.guess(code);
      const { code: named, state } = run.named.at(-1);
      franceMap.mark(named, state);
    }
    if (isOver()) finishDaily();
    renderStatus();
    if (isOver()) focusEnd();
  }

  function startDuelRound(round) {
    duel = round;
    number = null;
    start(round.settings, round.pick);
  }

  // route: [start, end] to play that one only.
  function start(newSettings, route = null) {
    settings = newSettings;
    run = createRun(departments, { spare: settings.spare, steps: settings.steps, route });
    record = progress.read().routes;
    app.showScreen($('route'));
    franceMap ??= drawRouteMap($('route-map'), departments);
    showRoute();
  }

  const isOver = () => run.linked || run.lost;

  function showRoute() {
    const { start, end, minimum, completed } = run;
    $('route-number').textContent = duel?.title
      ?? (number === null ? `Trajet ${completed + 1}` : `Trajet du jour n° ${number}`);
    $('route-next').textContent = duel ? duel.next : 'Trajet suivant';
    $('route-hint').textContent = duel ? 'Coup de pouce (1 en trop)' : 'Coup de pouce (2 essais)';
    showRival(franceMap, $('route-rival'), names, null);
    $('route-title').replaceChildren(...[start, ' → ', end].map((element) => {
      if (!names.has(element)) return element;
      const name = document.createElement('span'); // avoids splitting a compound name
      name.textContent = names.get(element);
      return name;
    }));
    slideIn($('route-title'));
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

  function refuse(message) {
    playSound('refused');
    shake($('route-form'));
    announce(message);
  }

  // Tries left, departments named and buttons of the moment.
  function renderStatus() {
    const { tries, named, linked, lost } = run;
    const over = isOver();
    // At the end of a duel round, the totals of both players may be there.
    if (!duel || !over) {
      $('points').textContent = tries;
      $('unit').textContent = tries > 1 ? ' essais' : ' essai';
    }
    $('route-named').replaceChildren(...named.map(({ code, state }) => {
      const element = document.createElement('li');
      element.textContent = names.get(code);
      element.dataset.state = state;
      element.title = STATE_LABELS[state];
      return element;
    }).reverse());
    $('route-form').hidden = over;
    $('route-hint').hidden = over;
    $('route-hint').disabled = !run.canHint();
    $('route-next').hidden = duel ? !over : number !== null || !linked;
    $('route-end').hidden = Boolean(duel) || !over || !$('route-next').hidden;
  }

  // --- Flow ---

  function play(code) {
    const name = names.get(code);
    const state = run.guess(code);
    field.clear();
    if (state === 'already') refuse(`${name} est déjà sur la carte.`);
    else if (state === 'isolated') refuse('La Corse ne touche aucun autre département : essai non compté.');
    else place(code, state, `${name} : ${{
      good: 'sur la bonne route !', detour: 'pas loin, mais ça rallonge.', far: 'trop loin de la route.',
    }[state]}`);
  }

  function hint() {
    const code = run.hint();
    field.clear();
    place(code, 'hint', `Passez par ce département : ${names.get(code)}.`);
    if (!isOver()) field.focus();
  }

  function place(code, state, message) {
    if (number !== null) {
      progress.saveDailyRoute(number, { code, hint: state === 'hint' }, { found: run.linked, lost: run.lost });
    }
    franceMap.mark(code, state);
    announce(message, state);
    playSound(state);
    if (run.linked) arrive();
    else if (run.lost) lose();
    renderStatus();
    if (isOver()) focusEnd();
  }

  function focusEnd() {
    const next = $('route-next');
    (next.hidden ? $('route-title') : next).focus({ preventScroll: true });
  }

  function timeUp() {
    run.giveUp();
    field.clear();
    lose('Temps écoulé !');
    renderStatus();
    focusEnd();
  }

  function arrive() {
    const { named, minimum, completed } = run;
    const daily = number !== null;
    clock.stop();
    playSound(run.isPerfect() ? 'perfect' : 'success', AFTER_GUESS);
    if (!duel && !daily && isRanked('route', settings)) progress.saveRoutes(completed);
    app.profile.add(XP.route(run.isPerfect()) + (daily ? XP.dailyRoute : 0), { perfectRoutes: run.isPerfect() ? 1 : 0 });
    if (daily) {
      celebrate(departments); // once a day at most
      finishDaily();
      return;
    }
    franceMap.drawRoute(run.bestRoute());
    if (duel) {
      endDuelRound();
      return;
    }
    if (run.isPerfect()) announce('Trajet parfait ! Un essai gagné.', 'good');
    else if (named.length === minimum) announce('Arrivée, avec un coup de pouce !', 'good');
    else announce(`Arrivée ! ${plural(named.length, 'département')} nommés, ${minimum} suffisaient.`, 'good');
  }

  // Shows the result of the daily route, just finished or played earlier.
  function finishDaily() {
    const missing = run.missing();
    missing.forEach((code) => franceMap.mark(code, 'missed'));
    franceMap.drawRoute(run.bestRoute());
    const excess = run.excess();
    if (run.lost) announce(`Plus un seul essai ! Il manquait : ${toList(missing)}.`, 'far');
    else announce(excess === 0 ? 'Trajet parfait, rien en trop !' : `Arrivée, avec ${plural(excess, 'essai')} en trop !`, 'good');
    renderStreak();
    showEnd();
  }

  function renderStreak() {
    const { streak } = progress.getDailyRoute(number);
    const days = streak > 1 ? `${streak} jours de suite ! ` : '';
    $('route-record').classList.remove('new');
    $('route-record').textContent = `${days}Prochain trajet dans ${timeLeft()}`;
  }

  // Buttons at the end of a run or of the daily route.
  function showEnd() {
    const daily = number !== null;
    showEarned($('route-earned'), app.profile.earned());
    $('route-home').textContent = daily ? 'Mode trajet' : 'Réglages';
    $('route-replay').hidden = daily;
    $('route-share').classList.toggle('primary', daily);
    $('route-share').textContent = 'Partager';
    $('route-share').hidden = !daily && run.completed === 0;
  }

  // Score of the route, and what the opponent did on it.
  function endDuelRound(reason = '', missing = []) {
    const score = run.excess();
    const verdict = duel.onEnd({ score, codes: run.named.map(({ code }) => code) });
    let text = score === 0 ? 'Trajet parfait, rien en trop !' : `Arrivée ! ${score} en trop.`;
    if (run.lost) text = `Ce trajet compte pour ${score} en trop.`;
    if (verdict) text = `${verdict.text}.`;
    const answer = missing.length > 0 ? `Il manquait : ${toList(missing)}.` : '';
    announce([reason, text, answer].filter(Boolean).join(' '), run.lost || verdict?.lost ? 'far' : 'good');
    showRival(franceMap, $('route-rival'), names, duel.rival);
  }

  function lose(reason = 'Plus un seul essai !') {
    const { completed } = run;
    const ranked = isRanked('route', settings);
    clock.stop();
    if (number !== null) {
      playSound('fail', AFTER_GUESS);
      finishDaily();
      return;
    }
    $('route-map').classList.remove('no-borders'); // the answer, with its borders
    const missing = run.missing();
    // In a duel, the usual color is the opponent's.
    missing.forEach((code) => franceMap.mark(code, duel ? 'hint' : 'missed'));
    franceMap.drawRoute(run.bestRoute());
    const beaten = !duel && ranked && completed > record;
    // Any first run would be a record: nothing to celebrate yet.
    const celebrated = beaten && record > 0;
    playSound(celebrated ? 'record' : 'fail', AFTER_GUESS);
    if (celebrated) celebrate(departments);
    if (duel) {
      endDuelRound(reason, missing);
      return;
    }
    $('route-title').textContent = completed > 0
      ? `${plural(completed, 'trajet')} d'affilée` : reason;
    announce(`${completed > 0 ? `${reason} ` : ''}Il manquait : ${toList(missing)}.`);
    $('route-record').textContent = `Record : ${plural(record, 'trajet')}`;
    if (beaten) $('route-record').textContent = record > 0 ? 'Nouveau record !' : 'Premier record !';
    if (!ranked) $('route-record').textContent = 'Partie libre : ne compte pas pour le record.';
    $('route-record').classList.toggle('new', beaten);
    showEnd();
  }

  $('route-hint').addEventListener('click', hint);
  $('route-next').addEventListener('click', () => {
    if (duel) {
      duel.onNext();
      return;
    }
    run.next();
    showRoute();
  });
  $('route-replay').addEventListener('click', () => startRun(settings));
  $('route-share').addEventListener('click', async () => {
    const text = number === null
      ? routesText(run.completed, app.url()) : dailyRouteText(number, run, names, app.url());
    if (await share(text) === 'copied') $('route-share').textContent = 'Copié !';
  });

  // Height actually visible: it shrinks when the phone keyboard opens.
  const measure = () => document.documentElement.style
    .setProperty('--view', `${Math.round(window.visualViewport.height)}px`);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', measure);
    measure();
  }

  return {
    startDaily,
    startRun,
    startDuelRound,
    stop: clock.stop,
    // Time left before the next daily route.
    refresh: () => { if (number !== null && isOver()) renderStreak(); },
    // The daily route resumes where it was left: it cannot be lost.
    inProgress() {
      if (duel) return duel.started || run.named.length > 0;
      return number === null && !run.lost && (run.completed > 0 || run.named.length > 0);
    },
  };
}
