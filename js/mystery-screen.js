// Mystery mode screen: map, department input and result.
import { shake, slideIn } from './animation.js';
import { celebrate } from './confetti.js';
import { timeLeft } from './daily.js';
import { createDepartmentField, focusFirst } from './department-field.js';
import { drawRouteMap } from './map.js';
import { createMystery, DIRECTIONS, mysteriesText, mysteryText } from './mystery.js';
import { XP } from './profile.js';
import { showEarned } from './reward.js';
import { showRival } from './rival.js';
import { isRanked } from './settings.js';
import { share } from './share.js';
import { playSound } from './sound.js';

const AFTER_GUESS = 0.3; // in seconds: the sound of the result follows that of the last guess
const QUICK_TRIES = 3;   // or fewer: counts for a badge (see profile.js)

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

// app: { departments, showScreen, url, progress, profile, pick }, pick(number) giving the daily mystery.
export function createMysteryScreen(app) {
  const { departments, progress } = app;
  const names = new Map(departments.map(({ code, name }) => [code, name]));
  const play = createMystery(departments);
  let franceMap = null; // drawn on the first game
  let game = null;
  let number = null;    // of the daily mystery, or null in free play
  let settings = null;  // { borders, arrows, tries }
  let completed = 0;    // mysteries found in a row, in free play
  let record = 0;       // before this run
  let duel = null;      // round of a duel, or null: see route-screen.js

  const isOver = () => game.isFound() || game.isLost();

  const field = createDepartmentField($('mystery-form'), departments, {
    isNamed: (code) => game.guesses.some((guess) => guess.code === code),
    onPick: submit,
    onUnknown: refuse,
  });

  // Starts the daily mystery, resumes it, or shows its result if it is finished.
  function startDaily(dailyNumber, dailySettings) {
    duel = null;
    app.profile.begin();
    number = dailyNumber;
    settings = dailySettings;
    show(app.pick(number), progress.getMystery(number).guesses);
  }

  function startDuelRound(round) {
    duel = round;
    number = null;
    settings = round.settings;
    show(round.pick);
  }

  function startRun(newSettings) {
    duel = null;
    app.profile.begin();
    number = null;
    settings = newSettings;
    completed = 0;
    record = progress.read().mystery.record;
    showRandom();
  }

  function showRandom() {
    const previous = game?.target;
    const choices = departments.filter(({ code }) => code !== previous);
    show(choices[Math.floor(Math.random() * choices.length)].code);
  }

  function show(target, guesses = []) {
    game = play(target, settings.tries);
    app.showScreen($('mystery'));
    franceMap ??= drawRouteMap($('mystery-map'), departments);
    franceMap.clear();
    $('mystery-map').classList.toggle('no-borders', !settings.borders);
    $('mystery-number').textContent = duel?.title
      ?? (number === null ? `Mystère ${completed + 1}` : `Mystère du jour n° ${number}`);
    $('mystery-next').textContent = duel ? duel.next : 'Mystère suivant';
    showRival(franceMap, $('mystery-rival'), names, null);
    $('mystery-title').textContent = 'Quel département ?';
    slideIn($('mystery-title'));
    announce(settings.arrows
      ? 'Proposez un nom : vous aurez la distance et la direction.'
      : 'Proposez un nom : vous aurez la distance.');
    for (const code of guesses) place(game.guess(code));
    field.clear();
    if (isOver()) finish();
    renderStatus();
    focusFirst(isOver() ? $('mystery-title') : field, $('mystery-title'));
  }

  function announce(text, state = '') {
    $('mystery-message').textContent = text;
    $('mystery-message').dataset.state = state;
  }

  function refuse(message) {
    playSound('refused');
    shake($('mystery-form'));
    announce(message);
  }

  // "120 km ↗": the arrow is drawn, and read as a direction.
  function clue({ distance, direction }) {
    const parts = [`${distance} km`];
    if (settings.arrows && direction !== null) {
      const arrow = document.createElement('span');
      arrow.className = 'arrow';
      arrow.style.setProperty('--turn', `${45 * direction}deg`);
      arrow.setAttribute('role', 'img');
      arrow.setAttribute('aria-label', `direction ${DIRECTIONS[direction]}`);
      parts.push(' ', arrow);
    }
    return parts;
  }

  function place(guess) {
    franceMap.mark(guess.code, guess.state);
    const { code, state, neighbor } = guess;
    announce(`${names.get(code)}${neighbor ? ', voisin du mystère' : ''} : `, state);
    $('mystery-message').append(...clue(guess));
  }

  // Tries left, guesses made and buttons of the moment.
  function renderStatus() {
    const left = game.left();
    // At the end of a duel round, the totals of both players may be there.
    if (!duel || !isOver()) {
      $('points').textContent = left;
      $('unit').textContent = left > 1 ? ' essais' : ' essai';
    }
    $('mystery-guesses').replaceChildren(...game.guesses.map((guess) => {
      const element = document.createElement('li');
      const name = document.createElement('b');
      const proximity = document.createElement('i');
      name.textContent = names.get(guess.code);
      proximity.textContent = `${guess.proximity} %`;
      element.dataset.state = guess.state;
      element.style.setProperty('--proximity', `${guess.proximity}%`);
      const details = document.createElement('span');
      details.append(...(guess.state === 'found' ? ['trouvé'] : clue(guess)));
      element.append(name, details, proximity);
      return element;
    }).reverse());
    $('mystery-form').hidden = isOver();
    $('mystery-next').hidden = duel ? !isOver() : number !== null || !game.isFound();
    $('mystery-end').hidden = Boolean(duel) || !isOver() || !$('mystery-next').hidden;
  }

  function submit(code) {
    const guess = game.guess(code);
    field.clear();
    if (!guess) {
      refuse(`${names.get(code)} : déjà proposé.`);
      return;
    }
    if (number !== null) progress.saveMystery(number, code, { found: game.isFound(), lost: game.isLost() });
    else if (!duel && game.isFound()) {
      completed += 1;
      if (isRanked('mystery', settings)) progress.saveMysteries(completed);
    }
    if (game.isFound()) {
      const quick = game.guesses.length <= QUICK_TRIES;
      app.profile.add(XP.mystery(game.left()) + (number === null ? 0 : XP.dailyMystery), { quickMysteries: quick ? 1 : 0 });
    }
    place(guess);
    if (isOver()) finish();
    playResult(guess);
    renderStatus();
    if (isOver()) ($('mystery-next').hidden ? $('mystery-title') : $('mystery-next')).focus({ preventScroll: true });
  }

  // Not in finish(), which also shows a daily mystery already played.
  function playResult({ state }) {
    if (game.isFound()) {
      playSound(game.guesses.length === 1 ? 'perfect' : 'success');
      if (number !== null) celebrate(departments); // once a day at most
      return;
    }
    playSound(state);
    if (!game.isLost()) return;
    // Any first run would be a record: nothing to celebrate yet.
    const celebrated = isRecord() && record > 0;
    playSound(celebrated ? 'record' : 'fail', AFTER_GUESS);
    if (celebrated) celebrate(departments);
  }

  // Shows the answer and the result.
  function finish() {
    const { target } = game;
    const found = game.isFound();
    $('mystery-map').classList.remove('no-borders');
    // In a duel, the usual color is the opponent's.
    if (!found) franceMap.mark(target, duel ? 'hint' : 'missed');
    franceMap.label(target);
    const count = plural(game.guesses.length, 'essai');
    $('mystery-title').textContent = found ? names.get(target) : `C'était : ${names.get(target)}`;
    if (found) announce(game.guesses.length === 1 ? 'Du premier coup !' : `Trouvé en ${count} !`, 'found');
    else announce('Plus un seul essai !');
    if (duel) {
      endDuelRound();
      return;
    }

    $('mystery-share').textContent = 'Partager';
    $('mystery-share').hidden = number === null && completed === 0;
    $('mystery-replay').hidden = number !== null;
    $('mystery-share').classList.toggle('primary', number !== null);
    $('mystery-home').textContent = number === null ? 'Réglages' : 'Mode mystère';
    if (number === null) renderRecord();
    else renderStreak();
    showEarned($('mystery-earned'), app.profile.earned());
  }

  // Score of the mystery, and what the opponent did on it.
  function endDuelRound() {
    const score = game.score();
    const verdict = duel.onEnd({ score, codes: game.guesses.map(({ code }) => code) });
    if (verdict) announce(`${verdict.text}.`, verdict.lost ? 'far' : 'found');
    else if (game.isLost()) announce(`Plus un seul essai ! Ce mystère compte pour ${score} essais.`, 'far');
    showRival(franceMap, $('mystery-rival'), names, duel.rival);
  }

  const isRecord = () => !duel && number === null && isRanked('mystery', settings) && completed > record;

  function renderRecord() {
    const ranked = isRanked('mystery', settings);
    const beaten = isRecord();
    let text = `${plural(completed, 'mystère')} d'affilée. Record : ${Math.max(record, completed)}`;
    if (beaten) text = `${record > 0 ? 'Nouveau' : 'Premier'} record : ${plural(completed, 'mystère')} d'affilée !`;
    if (!ranked) text = `${plural(completed, 'mystère')} d'affilée, hors record.`;
    $('mystery-record').textContent = text;
    $('mystery-record').classList.toggle('new', beaten);
  }

  function renderStreak() {
    const { streak } = progress.getMystery(number);
    const days = streak > 1 ? `${streak} jours de suite ! ` : '';
    $('mystery-record').classList.remove('new');
    $('mystery-record').textContent = `${days}Prochain mystère dans ${timeLeft()}`;
  }

  $('mystery-next').addEventListener('click', () => (duel ? duel.onNext() : showRandom()));
  $('mystery-replay').addEventListener('click', () => startRun(settings));
  $('mystery-share').addEventListener('click', async () => {
    const text = number === null ? mysteriesText(completed, app.url()) : mysteryText(number, game, app.url());
    if (await share(text) === 'copied') $('mystery-share').textContent = 'Copié !';
  });

  return {
    startDaily,
    startRun,
    startDuelRound,
    // The daily mystery resumes where it was left: it cannot be lost.
    inProgress() {
      if (duel) return duel.started || game.guesses.length > 0;
      return number === null && !game.isLost() && (completed > 0 || game.guesses.length > 0);
    },
    // Time left before the next daily mystery.
    refresh: () => { if (number !== null && isOver()) renderStreak(); },
  };
}
