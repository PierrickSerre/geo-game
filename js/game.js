// Entry point: flow of a drawing game (rounds, final result), and links between pages and games.
import { animate, easeOut, prefersReducedMotion, slideIn } from './animation.js';
import { overlay, thumbnail } from './art.js';
import { createClock } from './clock.js';
import { celebrate, stopCelebration } from './confetti.js';
import { dailyNumber, pickDaily, pickDailyRoute, shareText, timeLeft } from './daily.js';
import { ask } from './dialog.js';
import { createDrawingArea } from './drawing.js';
import {
  challengeText, cleanNickname, compareScores, createDuelStore, decodeDuel, DUEL_MODES, duelTotal,
  encodeDuel, resultText, roundLevel, roundVerdict,
} from './duel.js';
import { fitToFrame, loadDepartments } from './geo.js';
import { enableOffline, offerInstall } from './install.js';
import { drawMiniMap, drawSummaryMap } from './map.js';
import { createMysteryScreen } from './mystery-screen.js';
import { createNavigation, PAGES, readHash } from './navigation.js';
import { createPages } from './pages.js';
import { createPreferences } from './preferences.js';
import { createProfile, XP } from './profile.js';
import { createProgress } from './progress.js';
import { notify, showEarned } from './reward.js';
import { pickRoutes } from './route.js';
import { createRouteScreen } from './route-screen.js';
import { compare, level, resample } from './score.js';
import { baseSettings, createSettings, isRanked } from './settings.js';
import { share } from './share.js';
import { listenToPlayer, playScore, playSound } from './sound.js';
import { createTutorial } from './tutorial.js';

const ROUND_COUNT = 5; // daily challenge
const MYSTERY_SEED = 1000; // another series of picks than the daily challenge
const SCORE_DURATION = 1500; // score count-up, in milliseconds
const TOTAL_DURATION = 1100; // same at the end of a game (see .fresh in style.css)
const GREAT_AVERAGE = 75; // celebrated in the daily challenge, which has no record

const MESSAGES = {
  'empty': "Dessinez le contour d'un seul trait.",
  'drawing': 'Relâchez pour fermer la forme.',
  'done': 'Satisfait de votre tracé ?',
  'too-small': 'Trop petit : dessinez plus grand.',
};

// Verdicts, from best to worst: [minimum score, text].
const VERDICTS = [
  [90, 'Bluffant !'],
  [75, 'Très bien vu !'],
  [60, 'Bel essai !'],
  [40, 'Ça se devine.'],
  [0, 'Pas facile, celui-là.'],
];
const GAME_VERDICTS = [
  [90, 'Cartographe hors pair'],
  [75, 'Sacrée mémoire !'],
  [60, 'Belle partie !'],
  [40, 'De bonnes bases'],
  [0, 'La prochaine sera la bonne'],
];

const LEAVE_GAME = {
  title: 'Quitter la partie ?',
  text: 'La partie en cours sera perdue.',
  accept: 'Quitter',
  refuse: 'Continuer',
};
const LEAVE_DUEL = {
  title: 'Quitter sans envoyer ?',
  text: "Votre ami n'a pas encore reçu le lien : ce duel sera perdu.",
  accept: 'Quitter',
  refuse: 'Rester',
};
const CLEAR_PROGRESS = {
  title: 'Tout effacer ?',
  text: 'Votre niveau, vos badges, vos records et votre carte seront perdus.',
  accept: 'Effacer',
  refuse: 'Annuler',
};

const $ = (id) => document.getElementById(id);
const screens = [...PAGES.map((page) => $(`page-${page}`)), $('round'), $('route'), $('mystery'), $('end')];

let departments = [];
let miniMap = null; // locates the department after validation
// { mode: 'draw' | 'daily' | 'duel', preview, seconds, picks, results: [{ score, drawing, trace,
// model, previous, rival }] }, plus: ranked for a drawing game; number for the daily challenge;
// kind (mode of the rounds), settings, nickname, opponent (null until they have played) and the
// received link for a duel. Without a drawing when time is up, drawing and trace are null. For a duel
// on the map, picks and results are those of duel.js. At the end, outcome is the name of its sound.
let game = null;
let receivedDuel = null; // { link, mode, settings, picks, players } waiting for the nickname
let previewTimer = null;
let stopScore = () => {};
let opened = false; // a page has been shown
let routeScreen = null;
let mysteryScreen = null;
let tutorial = null;
const progress = createProgress();
const settings = createSettings();
const duelStore = createDuelStore();
const profile = createProfile({
  progress,
  onReward({ badge, level: reached, title }) {
    if (badge) {
      notify(pages.medal(badge), `Badge : ${badge.name}`, badge.text);
      return;
    }
    const picture = document.createElement('span');
    picture.className = 'medal';
    picture.textContent = reached;
    notify(picture, `Niveau ${reached}`, title);
  },
  onChange: () => pages.renderLevel(),
});
const pages = createPages({ progress, settings, profile, duelStore });
const clock = createClock($('clock'));

const board = createDrawingArea($('drawing'), (state) => {
  $('status').textContent = MESSAGES[state];
  $('reset').disabled = state !== 'done';
  $('submit').disabled = state !== 'done';
  if (state === 'done') playSound('stroke');
  if (state === 'too-small') playSound('refused');
});

const pickVerdict = (list, score) => list.find(([minimum]) => score >= minimum)[1];
// Scores with and without preview are kept apart.
const countedMode = () => (game.preview ? 'easy' : 'classic');
const gameTotal = () => game.results.reduce((sum, { score }) => sum + score, 0);
const onMap = () => game.mode === 'duel' && game.kind !== 'draw';

function showScreen(screen) {
  stopCelebration();
  for (const e of screens) e.hidden = e !== screen;
  document.body.dataset.screen = screen.id; // the layout depends on it
  $('scoreboard').hidden = ![$('round'), $('route'), $('mystery')].includes(screen);
  $('dots').hidden = screen !== $('round');
  $('unit').hidden = false;
  window.scrollTo(0, 0);
}

// Moves the focus without scrolling the page: the active element has often just been hidden, which
// would lose keyboard and screen reader users.
function setFocus(id) {
  $(id).focus({ preventScroll: true });
}

// Picks without duplicates (Fisher-Yates shuffle, stopped after n items).
function pickRandom(list, n) {
  const copy = [...list];
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(Math.random() * (copy.length - i));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

function currentDepartment() {
  return game.picks[game.results.length];
}

// Draws a new game with the settings of the page.
function startDraw() {
  const { preview, rounds, seconds } = settings.get('draw');
  const ranked = isRanked('draw', settings.get('draw'));
  profile.begin();
  game = { mode: 'draw', preview, seconds, ranked, picks: pickRandom(departments, rounds), results: [] };
  navigation.startGame('#/draw/play');
  showScreen($('round'));
  startRound();
}

// Starts the daily challenge, resumes it, or shows its result if it is finished.
function openDaily() {
  const number = dailyNumber();
  const picks = pickDaily(departments, number, ROUND_COUNT);
  const results = progress.getDaily(number).results.map(({ score, trace }, i) => ({
    score,
    ...overlay(compare(trace, picks[i].outline)),
  }));
  profile.begin();
  game = { mode: 'daily', number, picks, results };
  navigation.startGame('#/daily/play');
  if (results.length === ROUND_COUNT) {
    showEnd();
  } else {
    showScreen($('round'));
    startRound();
  }
}

// --- Duel by link ---

const codes = () => departments.map(({ code }) => code);
const gameUrl = () => window.location.origin + window.location.pathname;
const duelUrl = (link) => `${gameUrl()}#duel=${link}`;
const departmentsFor = (picks) => picks.map((code) => departments.find((d) => d.code === code));

function pickDuel(kind, { steps }) {
  const { rounds } = DUEL_MODES[kind];
  if (kind !== 'route') return pickRandom(codes(), rounds);
  // Each route has one more department to cross.
  return pickRoutes(departments, Array.from({ length: rounds }, (_, i) => steps + i));
}

function startDuel(nickname) {
  duelStore.saveNickname(nickname);
  const kind = receivedDuel?.mode ?? settings.get('duel').mode;
  const values = receivedDuel?.settings ?? settings.get(`duel-${kind}`);
  const picks = receivedDuel?.picks ?? pickDuel(kind, values);
  profile.begin();
  game = {
    mode: 'duel',
    kind,
    settings: values,
    preview: values.preview,
    seconds: values.seconds,
    nickname,
    link: receivedDuel?.link ?? null,
    opponent: receivedDuel?.players[0] ?? null,
    picks: kind === 'draw' ? departmentsFor(picks) : picks,
    results: [],
  };
  // Reloading during a received duel leads back to the invitation.
  navigation.startGame(receivedDuel ? `#duel=${receivedDuel.link}&play` : '#/duel/play');
  if (onMap()) {
    startMapRound();
  } else {
    showScreen($('round'));
    startRound();
  }
}

// Round of a route or mystery duel, played on the screen of that mode.
function startMapRound() {
  const index = game.results.length;
  const rivalRound = game.opponent?.rounds[index];
  const last = index === game.picks.length - 1;
  const { name } = DUEL_MODES[game.kind];
  const screen = game.kind === 'route' ? routeScreen : mysteryScreen;
  screen.startDuelRound({
    pick: game.picks[index],
    settings: game.settings,
    title: `${name} ${index + 1} sur ${game.picks.length}`,
    next: last ? 'Voir le résultat' : `${name} suivant`,
    started: index > 0,
    rival: rivalRound ? { nickname: game.opponent.nickname, codes: rivalRound.codes } : null,
    onEnd(result) {
      game.results.push({ ...result, rival: rivalRound });
      renderDots();
      markLastDot();
      if (!rivalRound) return null;
      renderTotals();
      return {
        text: roundVerdict(game.kind, result.score, rivalRound.score),
        lost: compareScores(game.kind, result.score, rivalRound.score) < 0,
      };
    },
    onNext: advance,
  });
  renderDots();
  $('dots').hidden = false;
}

// Opens a duel link: a duel to take up, or a finished one.
function openDuel(link) {
  // A duel already played on this device shows its result.
  const duel = decodeDuel(duelStore.getResult(link) ?? link, codes());
  if (!duel) {
    navigation.leave('home');
    $('loading').textContent = 'Ce lien de duel est incomplet. Demandez à votre ami de vous le renvoyer.';
  } else if (duel.players.length === 1) {
    showPage('duel', { link, ...duel });
  } else {
    // The player who sent the duel learns its result.
    const mine = duelStore.takeSent(duel);
    const [sender, receiver] = duel.players.map(duelTotal);
    const won = mine && compareScores(duel.mode, sender, receiver) > 0;
    profile.begin();
    if (won) profile.add(XP.victory, { victories: 1 });
    showDuel(duel);
    if (won) celebrate(departments);
  }
}

// Finished duel, rebuilt from a link.
function showDuel({ mode: kind, settings: values, picks, players: [opponent, player] }) {
  const chosen = kind === 'draw' ? departmentsFor(picks) : picks;
  game = {
    mode: 'duel',
    kind,
    settings: values,
    viewing: true,
    nickname: player.nickname,
    opponent,
    picks: chosen,
    results: player.rounds.map((round, i) => {
      if (kind !== 'draw') return { ...round, rival: opponent.rounds[i] };
      const { score, trace } = round;
      const { outline } = chosen[i];
      const comparison = trace && compare(trace, outline);
      return { score, drawing: trace, ...overlay(comparison, opponent.rounds[i], outline) };
    }),
  };
  showEnd();
}

const me = () => ({
  nickname: game.nickname,
  rounds: game.results.map(({ score, drawing, codes: named }) => (
    onMap() ? { score, codes: named } : { score, trace: drawing })),
});

const currentDuel = () => ({
  mode: game.kind,
  settings: game.settings,
  picks: onMap() ? game.picks : game.picks.map(({ code }) => code),
  players: game.opponent ? [game.opponent, me()] : [me()],
});
const currentDuelLink = () => encodeDuel(currentDuel(), codes());

// End of a duel: waiting for the opponent, or scores of both players.
function showDuelEnd() {
  const { kind, opponent, viewing, nickname } = game;
  const { name, rule, sent, unit, lowest } = DUEL_MODES[kind];
  const total = gameTotal();
  $('caption').textContent = `Duel ${name.toLowerCase()}`;
  if (lowest) $('maximum').textContent = unit(total);
  if (!opponent) {
    $('end-title').textContent = 'À votre ami de jouer !';
    $('record').textContent = sent;
    $('share').textContent = 'Envoyer le duel';
    return;
  }
  const rivalTotal = duelTotal(opponent);
  const won = compareScores(kind, total, rivalTotal) > 0;
  if (total !== rivalTotal) game.outcome = won ? 'victory' : 'defeat';
  let title = `${won ? nickname : opponent.nickname} l'emporte !`;
  if (!viewing) title = won ? 'Victoire !' : 'Défaite...';
  if (total === rivalTotal) title = 'Égalité parfaite !';
  $('end-title').textContent = title;
  const scores = [[nickname, total, won], [opponent.nickname, rivalTotal, !won]];
  $('score-duel').replaceChildren(...scores.map(([player, points, winner]) => {
    const element = document.createElement('li');
    const value = document.createElement('strong');
    const label = document.createElement('span');
    value.textContent = points;
    if (lowest) {
      const small = document.createElement('small');
      small.textContent = unit(points);
      value.append(' ', small);
    }
    label.textContent = player;
    element.classList.toggle('winner', winner && total !== rivalTotal);
    element.append(label, value);
    return element;
  }));
  // The lowest total winning has to be said.
  $('record').textContent = [
    lowest && rule,
    !viewing && `Renvoyez le résultat à ${opponent.nickname} !`,
  ].filter(Boolean).join(' ');
  $('share').textContent = viewing ? 'Partager' : 'Envoyer le résultat';
  if (!viewing) {
    const result = currentDuelLink();
    duelStore.saveResult(game.link, result);
    navigation.renameGame(`#duel=${result}`); // reloading shows the result
  }
}

function startRound() {
  const { code, name, outline } = currentDepartment();
  stopScore();
  $('round-progress').textContent = `Département ${game.results.length + 1} sur ${game.picks.length}`;
  $('number').textContent = code;
  $('name').textContent = name;
  renderScoreboard();
  toggleResult(false);
  board.reset();
  slideIn($('name').parentElement);
  setFocus('name');
  if (game.preview) showPreview(outline);
  else clock.start(game.seconds, timeUp);
}

// Preview and countdown, while drawing is blocked.
function showPreview(outline) {
  let remaining = game.preview;
  board.show(...fitToFrame([outline]));
  $('status').textContent = 'Mémorisez la silhouette...';
  const countDown = () => {
    $('countdown').hidden = remaining === 0;
    $('countdown').textContent = remaining;
    playSound(remaining === 0 ? 'go' : 'tick');
    if (remaining === 0) {
      board.reset();
      clock.start(game.seconds, timeUp);
    } else {
      remaining -= 1;
      previewTimer = setTimeout(countDown, 1000);
    }
  };
  countDown();
}

// Progress dots and total, at the top of the screen.
function renderScoreboard() {
  renderDots();
  renderTotals();
}

// The round just finished stands out.
function markLastDot() {
  $('dots').children[game.results.length - 1].classList.add('latest');
}

const levelOf = (score) => (onMap() ? roundLevel(game.kind, score, game.settings) : level(score));

function renderDots() {
  $('dots').classList.toggle('many', game.picks.length > ROUND_COUNT);
  $('dots').replaceChildren(...game.picks.map((_, i) => {
    const dot = document.createElement('li');
    const result = game.results[i];
    if (result) {
      dot.textContent = result.score;
      dot.dataset.level = levelOf(result.score);
    } else if (i === game.results.length) {
      dot.className = 'current';
    }
    return dot;
  }));
}

function renderTotals() {
  const playedRounds = game.opponent?.rounds.slice(0, game.results.length);
  $('points').textContent = playedRounds ? `${gameTotal()} à ${duelTotal({ rounds: playedRounds })}` : gameTotal();
  $('unit').textContent = ' pts';
  $('unit').hidden = Boolean(playedRounds);
}

// Switches between the drawing controls and those following validation.
function toggleResult(visible) {
  $('reset').hidden = visible;
  $('submit').hidden = visible;
  $('next').hidden = !visible;
  $('result').hidden = !visible;
  $('legend').hidden = !visible;
  $('mini-map').toggleAttribute('hidden', !visible); // "hidden" does not exist as a property on an SVG
  // The animated score is unreadable for a screen reader: this text replaces it.
  $('status').classList.toggle('sr-only', visible);
}

// Time is up: the drawing counts as it is, if there is one.
function timeUp() {
  if (board.finish()) {
    submit();
    return;
  }
  const rivalRound = game.opponent?.rounds[game.results.length];
  const { model, rival } = overlay(null, rivalRound, currentDepartment().outline);
  board.show(model, rival?.trace);
  const verdict = rival ? roundVerdict('draw', 0, rival.score) : 'Temps écoulé !';
  showResult({ score: 0, drawing: null, trace: null, model, rival }, verdict);
}

function submit() {
  const drawing = resample(board.getOutline());
  const { code, outline } = currentDepartment();
  const comparison = compare(drawing, outline);
  const rivalRound = game.opponent?.rounds[game.results.length];
  const { trace, model, rival } = overlay(comparison, rivalRound, outline);
  const { score } = comparison;
  // Saved right away: leaving the game does not lose this score.
  const previous = progress.saveRound(countedMode(), code, score);
  let xp = XP.drawing(score);
  if (game.mode === 'daily') {
    const rounded = drawing.map((point) => point.map((v) => Math.round(v * 1000) / 1000));
    progress.saveDaily(game.number, { score, trace: rounded });
    if (game.results.length === ROUND_COUNT - 1) xp += XP.dailyCompleted;
  }
  profile.add(xp);
  board.reveal(drawing, trace, model, rival?.trace);
  // No gain shown for the daily challenge (incomplete after resuming) nor in a duel.
  const gain = game.mode === 'draw' ? previous : undefined;
  const verdict = rival ? roundVerdict('draw', score, rival.score) : pickVerdict(VERDICTS, score);
  showResult({ score, drawing, trace, model, rival, previous: gain }, verdict);
}

// Result of the round, under the revealed outline.
function showResult(result, verdict) {
  const { score, rival } = result;
  clock.stop();
  miniMap.locate(currentDepartment().code);
  game.results.push(result);

  $('legend-trace').hidden = !result.trace;
  $('legend-trace').textContent = rival ? 'Vous' : 'Votre tracé'; // three legends: less room
  $('legend-rival').hidden = !rival?.trace;
  $('legend-rival').textContent = game.opponent?.nickname ?? '';
  $('status').textContent = `Score : ${score} / 100. ${verdict}`;
  $('verdict').textContent = verdict;
  $('result').dataset.level = level(score);
  const stopCounting = animate(SCORE_DURATION, (t) => {
    const value = Math.round(score * easeOut(t));
    $('score').textContent = value;
    $('gauge').style.width = `${value}%`;
  });
  const stopSound = result.trace
    ? playScore(score, prefersReducedMotion() ? 0 : SCORE_DURATION / 1000, level(score))
    : playSound('timeUp');
  stopScore = () => {
    stopCounting();
    stopSound();
  };
  renderScoreboard();
  markLastDot();
  $('next').textContent =
    game.results.length < game.picks.length ? 'Département suivant' : 'Voir le résultat';
  toggleResult(true);
  setFocus('next');
}

function advance() {
  if (game.results.length === game.picks.length) {
    showEnd();
    finishGame();
    playEnd();
  } else if (onMap()) startMapRound();
  else startRound();
}

// What only a game just finished gives: the same result can be shown again later.
function finishGame() {
  if (game.mode === 'duel') {
    const won = game.outcome === 'victory';
    if (!game.opponent) duelStore.saveSent(currentDuel());
    profile.add(XP.duel + (won ? XP.victory : 0), { duels: 1, victories: won ? 1 : 0 });
  } else {
    profile.add(0); // the record may give a badge
  }
  showEarned($('end-earned'), profile.earned());
}

// Entrance of the result of a game just finished: the totals count up, then the title and the record
// appear. The style sheet does the rest, with the class "fresh".
function playEnd() {
  const duel = game.mode === 'duel';
  const numbers = (duel && game.opponent ? [...document.querySelectorAll('#score-duel strong')] : [$('total')])
    .map((element) => element.firstChild)
    .map((text) => ({ text, value: Number(text.data) }));
  // The lowest total may win a duel: its notes do not depend on it.
  const height = duel ? 60 : gameTotal() / game.picks.length;
  const celebrated = ['record', 'victory'].includes(game.outcome);
  const duration = prefersReducedMotion() ? 0 : TOTAL_DURATION;
  const stopSound = playScore(height, duration / 1000, game.outcome);
  $('end').classList.add('fresh');
  for (const { text } of numbers) text.data = 0; // before the first frame
  const stopCounting = animate(TOTAL_DURATION, (t) => {
    for (const { text, value } of numbers) text.data = Math.round(value * easeOut(t));
    if (t === 1 && celebrated) celebrate(departments);
  });
  stopScore = () => {
    stopCounting();
    stopSound();
  };
}

function gameTitle() {
  if (game.mode === 'daily') return `Défi du jour n° ${game.number}`;
  return [
    'Dessin',
    game.preview > 0 && 'avec aperçu',
    game.seconds > 0 && `chrono ${game.seconds} s`,
  ].filter(Boolean).join(', ');
}

function showEnd() {
  const total = gameTotal();
  game.outcome = 'end';
  if (game.mode === 'daily' && total / game.picks.length >= GREAT_AVERAGE) game.outcome = 'victory';
  $('end').classList.remove('fresh');
  showEarned($('end-earned'), profile.earned());
  stopScore();
  board.reset();
  $('end-title').textContent = pickVerdict(GAME_VERDICTS, total / game.picks.length);
  $('total').textContent = total;
  $('maximum').textContent = `/ ${100 * game.picks.length}`;
  $('caption').textContent = gameTitle();
  $('share').textContent = 'Partager';
  $('record').classList.remove('new');
  if (game.mode === 'daily') showStreak();
  else if (game.mode === 'duel') showDuelEnd();
  else showRecord(total);

  // After a solo game, back to the page with its settings; otherwise, to all the modes.
  $('back-home').textContent = game.mode === 'draw' ? 'Réglages' : 'Autres modes';
  const duel = game.mode === 'duel';
  const toSend = duel && !game.viewing;
  $('total-block').hidden = duel && Boolean(game.opponent);
  $('score-duel').hidden = !$('total-block').hidden;
  $('replay').textContent = duel ? 'Revanche' : 'Rejouer';
  $('replay').hidden = game.mode === 'daily' || (duel && !game.opponent);
  // The yellow button is the expected action: share a daily challenge or a duel, otherwise replay.
  const shareFirst = game.mode === 'daily' || toSend;
  $('share').classList.toggle('primary', shareFirst);
  $('share').classList.toggle('large', toSend);
  $('replay').classList.toggle('primary', !shareFirst);
  $('details').style.setProperty('--columns', Math.min(game.picks.length, ROUND_COUNT));
  $('details').replaceChildren(...game.picks.map(createCard));
  showScreen($('end'));
  setFocus('end-title');
}

function showRecord(total) {
  if (!game.ranked) {
    $('record').textContent = 'Partie libre : ne compte pas pour le record.';
    return;
  }
  const record = progress.saveGame(countedMode(), total);
  const first = record === null;
  const beaten = total > (record ?? 0);
  // Any first game would be a record: nothing to celebrate yet.
  if (beaten && !first) game.outcome = 'record';
  $('record').classList.toggle('new', beaten);
  $('record').textContent = `Record : ${record ?? 0}`;
  if (beaten) $('record').textContent = first ? 'Premier record !' : 'Nouveau record !';
}

function showStreak() {
  const { streak } = progress.getDaily(game.number);
  const days = streak > 1 ? `${streak} jours de suite ! ` : '';
  $('record').textContent = `${days}Prochain défi dans ${timeLeft()}`;
}

function currentShareText() {
  if (game.mode === 'duel') {
    const url = duelUrl(currentDuelLink());
    return game.opponent ? resultText(currentDuel(), url) : challengeText(game.kind, me(), url);
  }
  const title = game.mode === 'daily' ? `défi n° ${game.number}` : gameTitle().toLowerCase();
  return shareText(title, game.results.map(({ score }) => score), gameUrl());
}

async function shareGame() {
  const sharedGame = game; // the player may change screens while sharing
  const duel = game.mode === 'duel';
  // Copied duel: the link alone, which must open once pasted in the address bar.
  const result = await share(currentShareText(), duel
    ? { copy: duelUrl(currentDuelLink()), question: 'Copiez ce lien :' } : {});
  if (result) sharedGame.sent = true;
  if (result === 'copied') $('share').textContent = duel ? 'Lien copié, envoyez-le !' : 'Copié !';
}

// Summary of a round: both outlines overlaid or the map, the name and the score.
function createCard(pick, i) {
  const { score, trace, model, previous, rival, codes: named } = game.results[i];
  const element = document.createElement('li');
  element.style.setProperty('--i', i); // they arrive one after the other
  element.innerHTML = `
    ${thumbnail({ trace, model, rival: rival?.trace })}
    <span class="plate"></span>
    <span class="name"></span>
    <span class="gain"></span>
    <strong></strong>`;
  const given = onMap() ? departmentsFor([pick].flat()) : [pick];
  if (onMap()) {
    drawSummaryMap(element.querySelector('svg'), departments, {
      given: given.map(({ code }) => code), mine: named, rival: rival?.codes,
    });
  }
  if (given.length > 1) element.querySelector('.plate').remove(); // ends of a route
  else element.querySelector('.plate').textContent = given[0].code;
  element.querySelector('.name').textContent = given.map(({ name }) => name).join(' → ');
  if (previous === null) element.querySelector('.gain').textContent = 'Nouveau';
  else if (score > previous) element.querySelector('.gain').textContent = `+${score - previous}`;
  element.querySelector('strong').textContent = score;
  element.querySelector('strong').dataset.level = levelOf(score);
  if (rival) {
    const rivalScore = document.createElement('strong');
    rivalScore.className = 'rival-score';
    rivalScore.textContent = rival.score;
    rivalScore.dataset.level = levelOf(rival.score);
    element.append(rivalScore);
    const result = compareScores(game.kind, score, rival.score);
    element.querySelector('strong').classList.toggle('loser', result < 0);
    rivalScore.classList.toggle('loser', result > 0);
    const winner = result > 0 ? game.nickname : game.opponent.nickname;
    element.querySelector('.gain').textContent = score === rival.score ? 'Égalité' : winner;
  }
  return element;
}

// --- Pages ---

// Stops everything that is running before changing screens.
function stopGame() {
  clearTimeout(previewTimer);
  clock.stop();
  routeScreen?.stop();
  stopScore();
  $('countdown').hidden = true;
  board.reset();
}

function showPage(page, received = null) {
  if (page === 'duel') {
    receivedDuel = received;
    $('nickname').value = duelStore.getNickname();
  }
  // Solo modes are found under "Jouer".
  const section = ['draw', 'route', 'mystery'].includes(page) ? 'home' : page;
  for (const link of document.querySelectorAll('.nav a')) {
    if (link.dataset.page === section) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  showScreen($(`page-${page}`));
  pages.render(page, received);
}

// Called by the navigation, for a page or a duel link.
function open({ page, duel }) {
  if (duel !== undefined && departments.length === 0) return; // read again once they are loaded
  const firstPage = !opened;
  opened = true;
  stopGame();
  $('loading').textContent = '';
  if (duel !== undefined) {
    openDuel(duel);
    return;
  }
  showPage(page);
  // The link or button just used may be hidden now.
  if (!firstPage) $(`page-${page}`).querySelector('h2').focus({ preventScroll: true });
}

// Asks before losing something.
async function canLeave() {
  if (!$('route').hidden) return !routeScreen.inProgress() || ask(LEAVE_GAME);
  if (!$('mystery').hidden) return !mysteryScreen.inProgress() || ask(LEAVE_GAME);
  if (!$('round').hidden) {
    // The daily challenge resumes where it was left: nothing to confirm.
    const wouldLose = game.mode !== 'daily' && game.results.length > 0;
    return !wouldLose || ask(LEAVE_GAME);
  }
  const linkLost = game.mode === 'duel' && !game.viewing && !game.opponent && !game.sent;
  return !linkLost || ask(LEAVE_DUEL);
}

const navigation = createNavigation({ open, canLeave });
listenToPlayer();
createPreferences(settings);
offerInstall();

// Buttons starting a game, after a demo if the mode is new to the player.
function onPlay(selector, mode, start) {
  for (const button of document.querySelectorAll(selector)) {
    button.addEventListener('click', () => tutorial.before(mode, start));
  }
}
onPlay('#home-daily-play, #daily-daily-play', 'draw', openDaily);
onPlay('#play-draw', 'draw', startDraw);
onPlay('[data-daily="route"] button', 'route', () => {
  navigation.startGame('#/route/play');
  routeScreen.startDaily(dailyNumber(), baseSettings('route'));
});
onPlay('#play-route', 'route', () => {
  navigation.startGame('#/route/play');
  routeScreen.startRun(settings.get('route'));
});
onPlay('#play-mystery', 'mystery', () => {
  navigation.startGame('#/mystery/play');
  mysteryScreen.startRun(settings.get('mystery'));
});
onPlay('[data-daily="mystery"] button', 'mystery', () => {
  navigation.startGame('#/mystery/play');
  mysteryScreen.startDaily(dailyNumber(), baseSettings('mystery'));
});
$('duel-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const nickname = cleanNickname($('nickname').value);
  $('nickname').value = nickname;
  const mode = receivedDuel?.mode ?? settings.get('duel').mode;
  if (nickname) tutorial.before(mode, () => startDuel(nickname));
  else $('duel-form').reportValidity();
});
$('reset').addEventListener('click', () => {
  board.reset();
  setFocus('name');
});
$('submit').addEventListener('click', submit);
$('next').addEventListener('click', advance);
$('quit').addEventListener('click', async () => {
  if (await canLeave()) navigation.leave();
});
$('replay').addEventListener('click', () => {
  if (game.mode !== 'duel') {
    startDraw();
    return;
  }
  // The return match is offered under the same rules.
  settings.set('duel', 'mode', game.kind);
  for (const [name, value] of Object.entries(game.settings)) settings.set(`duel-${game.kind}`, name, value);
  navigation.leave('duel');
});
$('share').addEventListener('click', shareGame);
$('route-home').addEventListener('click', () => navigation.leave('route'));
$('mystery-home').addEventListener('click', () => navigation.leave('mystery'));
$('back-home').addEventListener('click', async () => {
  if (await canLeave()) navigation.leave(game.mode === 'draw' ? 'draw' : 'home');
});
$('clear').addEventListener('click', async () => {
  if (!await ask(CLEAR_PROGRESS)) return;
  progress.clear();
  pages.render('profile');
});

// Page left open: the daily challenge and the time left must follow the clock.
function refresh() {
  if (document.hidden || departments.length === 0) return;
  pages.refresh();
  if (!$('route').hidden) routeScreen.refresh();
  if (!$('mystery').hidden) mysteryScreen.refresh();
  if (!$('end').hidden && game.mode === 'daily') showStreak();
}
setInterval(refresh, 30000);
document.addEventListener('visibilitychange', refresh);

// A page can be shown while the departments are loading; a duel cannot.
navigation.read();
$('loading').textContent = 'Chargement des départements...';

try {
  departments = await loadDepartments();
  routeScreen = createRouteScreen({
    departments,
    showScreen,
    url: gameUrl,
    progress,
    profile,
    pick: (number) => pickDailyRoute(departments, number),
  });
  mysteryScreen = createMysteryScreen({
    departments,
    showScreen,
    url: gameUrl,
    progress,
    profile,
    pick: (number) => pickDaily(departments, number, 1, MYSTERY_SEED)[0].code,
  });
  tutorial = createTutorial({ departments, settings, progress });
  miniMap = drawMiniMap($('mini-map'), departments);
  pages.load(departments);
  $('loading').textContent = '';
  if (readHash(window.location.hash).duel !== undefined) navigation.read();
  else pages.render(PAGES.find((page) => !$(`page-${page}`).hidden));
  enableOffline();
} catch (error) {
  console.error(error);
  if (departments.length === 0) {
    $('loading').textContent = 'Impossible de charger les départements. Rechargez la page.';
  }
}
