// Entry point: flow of a drawing game (rounds, final result), and links between pages and games.
import { animate, easeOut } from './animation.js';
import { overlay, thumbnail } from './art.js';
import { createClock } from './clock.js';
import { dailyNumber, pickDaily, shareText, timeLeft } from './daily.js';
import { ask } from './dialog.js';
import { createDrawingArea } from './drawing.js';
import {
  challengeText, cleanNickname, createDuelStore, decodeDuel, duelTotal, encodeDuel, resultText,
} from './duel.js';
import { fitToFrame, loadDepartments } from './geo.js';
import { drawMiniMap } from './map.js';
import { createMysteryScreen } from './mystery-screen.js';
import { createNavigation, PAGES } from './navigation.js';
import { createPages } from './pages.js';
import { createProgress } from './progress.js';
import { createRouteScreen } from './route-screen.js';
import { compare, level, resample } from './score.js';
import { baseSettings, createSettings, isRanked } from './settings.js';
import { share } from './share.js';

const ROUND_COUNT = 5; // daily challenge and duel
const MYSTERY_SEED = 1000; // another series of picks than the daily challenge
const SCORE_DURATION = 1500; // score count-up, in milliseconds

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
  text: 'Vos records, votre carte et vos séries seront perdus.',
  accept: 'Effacer',
  refuse: 'Annuler',
};

const $ = (id) => document.getElementById(id);
const screens = [...PAGES.map((page) => $(`page-${page}`)), $('round'), $('route'), $('mystery'), $('end')];

let departments = [];
let miniMap = null; // locates the department after validation
// { mode: 'draw' | 'daily' | 'duel', preview, seconds, picks, results: [{ score, drawing, trace,
// model, previous, rival }] }, plus: ranked for a drawing game; number for the daily challenge;
// nickname, opponent (null until they have played) and the received link for a duel. Without a
// drawing when time is up, drawing and trace are null.
let game = null;
let receivedDuel = null; // { link, picks, players } waiting for the nickname
let previewTimer = null;
let stopScore = () => {};
let opened = false; // a page has been shown
let routeScreen = null;
let mysteryScreen = null;
const progress = createProgress();
const settings = createSettings();
const pages = createPages({ progress, settings });
const clock = createClock($('clock'));
const duelStore = createDuelStore();

const board = createDrawingArea($('drawing'), (state) => {
  $('status').textContent = MESSAGES[state];
  $('reset').disabled = state !== 'done';
  $('submit').disabled = state !== 'done';
});

const pickVerdict = (list, score) => list.find(([minimum]) => score >= minimum)[1];
// Scores with and without preview are kept apart.
const countedMode = () => (game.preview ? 'easy' : 'classic');
const gameTotal = () => game.results.reduce((sum, { score }) => sum + score, 0);

function showScreen(screen) {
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

// Prepares the duel page, to start a duel or take up the one received.
function prepareDuel(received = null) {
  receivedDuel = received;
  const opponent = received?.players[0].nickname;
  $('duel-title').textContent = received ? `${opponent} vous défie !` : 'Défiez un ami';
  $('duel-text').textContent = received
    ? 'Dessinez les mêmes 5 départements. Après chaque dessin, vous verrez le sien. Le meilleur total gagne.'
    : 'Dessinez 5 départements, puis envoyez le lien : votre ami jouera les mêmes. Le meilleur total gagne.';
  $('duel-play').textContent = received ? 'Relever le défi' : 'Commencer';
  $('nickname').value = duelStore.getNickname();
}

function startDuel(nickname) {
  duelStore.saveNickname(nickname);
  game = {
    mode: 'duel',
    nickname,
    link: receivedDuel?.link ?? null,
    opponent: receivedDuel?.players[0] ?? null,
    picks: receivedDuel ? departmentsFor(receivedDuel.picks) : pickRandom(departments, ROUND_COUNT),
    results: [],
  };
  // Reloading during a received duel leads back to the invitation.
  navigation.startGame(receivedDuel ? `#duel=${receivedDuel.link}&play` : '#/duel/play');
  showScreen($('round'));
  startRound();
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
    showDuel(duel);
  }
}

// Finished duel, rebuilt from a link.
function showDuel({ picks, players: [opponent, player] }) {
  const chosen = departmentsFor(picks);
  game = {
    mode: 'duel',
    viewing: true,
    nickname: player.nickname,
    opponent,
    picks: chosen,
    results: player.rounds.map(({ score, trace }, i) => ({
      score,
      drawing: trace,
      ...overlay(compare(trace, chosen[i].outline), opponent.rounds[i], chosen[i].outline),
    })),
  };
  showEnd();
}

const me = () => ({
  nickname: game.nickname,
  rounds: game.results.map(({ score, drawing }) => ({ score, trace: drawing })),
});

function currentDuelLink() {
  const players = game.opponent ? [game.opponent, me()] : [me()];
  return encodeDuel({ picks: game.picks.map(({ code }) => code), players }, codes());
}

function duelVerdict(score, rivalScore) {
  if (score === rivalScore) return `Égalité, ${score} partout`;
  return `${score > rivalScore ? 'Gagné' : 'Perdu'}, ${score} à ${rivalScore}`;
}

// End of a duel: waiting for the opponent, or scores of both players.
function showDuelEnd() {
  const { opponent, viewing, nickname } = game;
  const total = gameTotal();
  $('caption').textContent = 'Duel';
  if (!opponent) {
    $('end-title').textContent = 'À votre ami de jouer !';
    $('record').textContent = 'Envoyez-lui le lien : il dessinera les mêmes départements, puis vous renverra le résultat.';
    $('share').textContent = 'Envoyer le duel';
    return;
  }
  const rivalTotal = duelTotal(opponent);
  const winner = total > rivalTotal ? nickname : opponent.nickname;
  let title = `${winner} l'emporte !`;
  if (!viewing) title = total > rivalTotal ? 'Victoire !' : 'Défaite...';
  if (total === rivalTotal) title = 'Égalité parfaite !';
  $('end-title').textContent = title;
  const scores = [[nickname, total, rivalTotal], [opponent.nickname, rivalTotal, total]];
  $('score-duel').replaceChildren(...scores.map(([name, points, other]) => {
    const element = document.createElement('li');
    const value = document.createElement('strong');
    const label = document.createElement('span');
    value.textContent = points;
    label.textContent = name;
    element.classList.toggle('winner', points > other);
    element.append(label, value);
    return element;
  }));
  $('record').textContent = viewing ? '' : `Renvoyez le résultat à ${opponent.nickname} !`;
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
  $('dots').classList.toggle('many', game.picks.length > ROUND_COUNT);
  $('dots').replaceChildren(...game.picks.map((_, i) => {
    const dot = document.createElement('li');
    const result = game.results[i];
    if (result) {
      dot.textContent = result.score;
      dot.dataset.level = level(result.score);
    } else if (i === game.results.length) {
      dot.className = 'current';
    }
    return dot;
  }));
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
  const [model] = fitToFrame([currentDepartment().outline]);
  board.show(model);
  showResult({ score: 0, drawing: null, trace: null, model }, 'Temps écoulé !');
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
  if (game.mode === 'daily') {
    const rounded = drawing.map((point) => point.map((v) => Math.round(v * 1000) / 1000));
    progress.saveDaily(game.number, { score, trace: rounded });
  }
  board.reveal(drawing, trace, model, rival?.trace);
  // No gain shown for the daily challenge (incomplete after resuming) nor in a duel.
  const gain = game.mode === 'draw' ? previous : undefined;
  const verdict = rival ? duelVerdict(score, rival.score) : pickVerdict(VERDICTS, score);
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
  $('legend-rival').hidden = !rival;
  $('legend-rival').textContent = game.opponent?.nickname ?? '';
  $('status').textContent = `Score : ${score} / 100. ${verdict}`;
  $('verdict').textContent = verdict;
  $('result').dataset.level = level(score);
  stopScore = animate(SCORE_DURATION, (t) => {
    const value = Math.round(score * easeOut(t));
    $('score').textContent = value;
    $('gauge').style.width = `${value}%`;
  });
  renderScoreboard();
  $('next').textContent =
    game.results.length < game.picks.length ? 'Département suivant' : 'Voir le résultat';
  toggleResult(true);
  setFocus('next');
}

function advance() {
  if (game.results.length < game.picks.length) startRound();
  else showEnd();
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
  const beaten = total > (record ?? 0);
  $('record').classList.toggle('new', beaten);
  $('record').textContent = beaten ? 'Nouveau record !' : `Record : ${record ?? 0}`;
}

function showStreak() {
  const { streak } = progress.getDaily(game.number);
  const days = streak > 1 ? `${streak} jours de suite ! ` : '';
  $('record').textContent = `${days}Prochain défi dans ${timeLeft()}`;
}

function currentShareText() {
  if (game.mode === 'duel') {
    const url = duelUrl(currentDuelLink());
    return game.opponent ? resultText([game.opponent, me()], url) : challengeText(me(), url);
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

// Summary of a round: both outlines overlaid, the name and the score.
function createCard({ code, name }, i) {
  const { score, trace, model, previous, rival } = game.results[i];
  const element = document.createElement('li');
  element.innerHTML = `
    ${thumbnail({ trace, model, rival: rival?.trace })}
    <span class="plate"></span>
    <span class="name"></span>
    <span class="gain"></span>
    <strong></strong>`;
  element.querySelector('.plate').textContent = code;
  element.querySelector('.name').textContent = name;
  if (previous === null) element.querySelector('.gain').textContent = 'Nouveau';
  else if (score > previous) element.querySelector('.gain').textContent = `+${score - previous}`;
  element.querySelector('strong').textContent = score;
  element.querySelector('strong').dataset.level = level(score);
  if (rival) {
    const rivalScore = document.createElement('strong');
    rivalScore.className = 'rival-score';
    rivalScore.textContent = rival.score;
    rivalScore.dataset.level = level(rival.score);
    element.append(rivalScore);
    element.querySelector('strong').classList.toggle('loser', score < rival.score);
    rivalScore.classList.toggle('loser', rival.score < score);
    const winner = score > rival.score ? game.nickname : game.opponent.nickname;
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
  if (page === 'duel') prepareDuel(received);
  // Solo modes are found under "Jouer".
  const section = ['draw', 'route', 'mystery'].includes(page) ? 'home' : page;
  for (const link of document.querySelectorAll('.nav a')) {
    if (link.dataset.page === section) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  showScreen($(`page-${page}`));
  pages.render(page);
}

// Called by the navigation, for a page or a duel link.
function open({ page, duel }) {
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

for (const page of ['home', 'daily']) $(`${page}-daily-play`).addEventListener('click', openDaily);
$('play-draw').addEventListener('click', startDraw);
$('play-route').addEventListener('click', () => {
  navigation.startGame('#/route/play');
  routeScreen.startRun(settings.get('route'));
});
$('play-mystery').addEventListener('click', () => {
  navigation.startGame('#/mystery/play');
  mysteryScreen.startRun(settings.get('mystery'));
});
$('play-mystery-daily').addEventListener('click', () => {
  navigation.startGame('#/mystery/play');
  mysteryScreen.startDaily(dailyNumber(), baseSettings('mystery'));
});
$('duel-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const nickname = cleanNickname($('nickname').value);
  $('nickname').value = nickname;
  if (nickname) startDuel(nickname);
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
  if (game.mode === 'duel') navigation.leave('duel');
  else startDraw();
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
  pages.render('map');
});

// Page left open: the daily challenge and the time left must follow the clock.
function refresh() {
  if (document.hidden || departments.length === 0) return;
  pages.refresh();
  if (!$('mystery').hidden) mysteryScreen.refresh();
  if (!$('end').hidden && game.mode === 'daily') showStreak();
}
setInterval(refresh, 30000);
document.addEventListener('visibilitychange', refresh);

// A page can be shown while the departments are loading; a duel cannot.
const waiting = !window.location.hash.includes('duel=');
if (waiting) navigation.read();
$('loading').textContent = 'Chargement des départements...';

try {
  departments = await loadDepartments();
  routeScreen = createRouteScreen({
    departments,
    showScreen,
    url: gameUrl,
    getRecord: () => progress.read().routes,
    saveRecord: progress.saveRoutes,
  });
  mysteryScreen = createMysteryScreen({
    departments,
    showScreen,
    url: gameUrl,
    progress,
    pick: (number) => pickDaily(departments, number, 1, MYSTERY_SEED)[0].code,
  });
  miniMap = drawMiniMap($('mini-map'), departments);
  pages.load(departments);
  $('loading').textContent = '';
  const shown = PAGES.find((page) => !$(`page-${page}`).hidden);
  if (waiting) pages.render(shown);
  else navigation.read();
} catch (error) {
  console.error(error);
  if (departments.length === 0) {
    $('loading').textContent = 'Impossible de charger les départements. Rechargez la page.';
  }
}
