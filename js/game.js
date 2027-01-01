// Entry point: flow of a game (home, rounds, final result).
import { animate, easeOut } from './animation.js';
import { drawMap, drawMiniMap } from './map.js';
import { dailyNumber, timeLeft, shareText, pickDaily } from './daily.js';
import { createDrawingArea } from './drawing.js';
import {
  createDuelStore, decodeDuel, encodeDuel, cleanNickname, challengeText, resultText, duelTotal,
} from './duel.js';
import { createRouteScreen } from './route-screen.js';
import { fitToFrame, loadDepartments } from './geo.js';
import { share } from './share.js';
import { createProgress, MODES } from './progress.js';
import { compare, level, resample } from './score.js';

const ROUND_COUNT = 5;
const PREVIEW_SECONDS = 3; // easy mode, in seconds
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

const $ = (id) => document.getElementById(id);
const screens = [$('home'), $('duel'), $('round'), $('route'), $('end')];

let departments = [];
let franceMap = null;
let miniMap = null; // locates the department after validation
let mapMode = null; // mode whose scores are shown on the map
// { mode, picks, results: [{ score, drawing, trace, model, previous, rival }] }, plus: for the
// daily challenge, number; for a duel, nickname, opponent (null until they have played) and the
// received link.
let game = null;
let receivedDuel = null; // { link, picks, players } waiting for the nickname
let timer = null; // easy mode countdown
let stopScore = () => {};
let routeScreen = null; // route mode screen
const progress = createProgress();
const duelStore = createDuelStore();

const board = createDrawingArea($('drawing'), (state) => {
  $('status').textContent = MESSAGES[state];
  $('reset').disabled = state !== 'done';
  $('submit').disabled = state !== 'done';
});

const pickVerdict = (list, score) => list.find(([minimum]) => score >= minimum)[1];
// Daily challenge and duel are played without help: their scores count on the classic mode map.
const countedMode = () => (game.mode === 'easy' ? 'easy' : 'classic');
const gameTotal = () => game.results.reduce((sum, { score }) => sum + score, 0);

function showScreen(screen) {
  for (const e of screens) e.hidden = e !== screen;
  document.body.dataset.screen = screen.id; // the layout depends on it
  $('scoreboard').hidden = ![$('round'), $('route')].includes(screen);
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

function startGame(mode) {
  game = { mode, picks: pickRandom(departments, ROUND_COUNT), results: [] };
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
  if (results.length === ROUND_COUNT) {
    showEnd();
  } else {
    showScreen($('round'));
    startRound();
  }
}

// Places the compared outlines in the same frame, with the opponent's drawing if there is one:
// rival = { score, trace }.
function overlay(comparison, rivalRound, outline) {
  const outlines = [comparison.trace, comparison.model];
  if (rivalRound) outlines.push(compare(rivalRound.trace, outline).trace);
  const [trace, model, rivalTrace] = fitToFrame(outlines);
  const rival = rivalRound && { score: rivalRound.score, trace: rivalTrace };
  return { trace, model, rival };
}

// --- Duel by link ---

const codes = () => departments.map(({ code }) => code);
const gameUrl = () => window.location.origin + window.location.pathname;
const duelUrl = (link) => `${gameUrl()}#duel=${link}`;
const departmentsFor = (picks) => picks.map((code) => departments.find((d) => d.code === code));

// Removes the open duel from the URL, so that reloading does not go back to it.
function clearUrl() {
  if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
}

// Asks for the nickname, to start a duel or take up the one received.
function askNickname(received = null) {
  receivedDuel = received;
  if (!received) clearUrl();
  const opponent = received?.players[0].nickname;
  $('duel-title').textContent = received ? `${opponent} vous défie !` : 'Défiez un ami';
  $('duel-text').textContent = received
    ? 'Dessinez les mêmes 5 départements. Après chaque dessin, vous verrez le sien. Le meilleur total gagne.'
    : 'Dessinez 5 départements, puis envoyez le lien : votre ami jouera les mêmes. Le meilleur total gagne.';
  $('duel-play').textContent = received ? 'Relever le défi' : 'Commencer';
  $('nickname').value = duelStore.getNickname();
  showScreen($('duel'));
  setFocus('duel-title');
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
  showScreen($('round'));
  startRound();
}

// Reads the URL: a duel to take up, a finished duel, or nothing.
function openLink() {
  const link = new URLSearchParams(window.location.hash.slice(1)).get('duel');
  if (link === null) return;
  // A duel already played on this device shows its result.
  const duel = decodeDuel(duelStore.getResult(link) ?? link, codes());
  leaveGame();
  if (!duel) {
    goHome();
    $('loading').textContent = 'Ce lien de duel est incomplet. Demandez à votre ami de vous le renvoyer.';
  } else if (duel.players.length === 1) {
    askNickname({ link, ...duel });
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
    window.history.replaceState(null, '', duelUrl(result)); // reloading shows the result
  }
}

function startRound() {
  const { code, name, outline } = currentDepartment();
  stopScore();
  $('round-progress').textContent = `Département ${game.results.length + 1} sur ${ROUND_COUNT}`;
  $('number').textContent = code;
  $('name').textContent = name;
  renderScoreboard();
  toggleResult(false);
  board.reset();
  setFocus('name');
  if (game.mode === 'easy') showPreview(outline);
}

// Easy mode: preview and countdown, while drawing is blocked.
function showPreview(outline) {
  let remaining = PREVIEW_SECONDS;
  board.show(...fitToFrame([outline]));
  $('status').textContent = 'Mémorisez la silhouette...';
  const countDown = () => {
    $('countdown').hidden = remaining === 0;
    $('countdown').textContent = remaining;
    if (remaining === 0) {
      board.reset();
    } else {
      remaining -= 1;
      timer = setTimeout(countDown, 1000);
    }
  };
  countDown();
}

// Progress dots and total, at the top of the screen.
function renderScoreboard() {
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

function submit() {
  const drawing = resample(board.getOutline());
  const { outline } = currentDepartment();
  const comparison = compare(drawing, outline);
  const rivalRound = game.opponent?.rounds[game.results.length];
  const { trace, model, rival } = overlay(comparison, rivalRound, outline);
  const { score } = comparison;
  const verdict = rival ? duelVerdict(score, rival.score) : pickVerdict(VERDICTS, score);
  // Saved right away: leaving the game does not lose this score.
  const previous = progress.saveRound(countedMode(), currentDepartment().code, score);
  if (game.mode === 'daily') {
    const rounded = drawing.map((point) => point.map((v) => Math.round(v * 1000) / 1000));
    progress.saveDaily(game.number, { score, trace: rounded });
  }
  miniMap.locate(currentDepartment().code);
  // No gain shown for the daily challenge (incomplete after resuming) nor in a duel.
  const gain = ['daily', 'duel'].includes(game.mode) ? undefined : previous;
  game.results.push({ score, drawing, trace, model, rival, previous: gain });

  $('legend-trace').textContent = rival ? 'Vous' : 'Votre tracé'; // three legends: less room
  $('legend-rival').hidden = !rival;
  $('legend-rival').textContent = game.opponent?.nickname ?? '';
  board.reveal(drawing, trace, model, rival?.trace);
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
    game.results.length < ROUND_COUNT ? 'Département suivant' : 'Voir le résultat';
  toggleResult(true);
  setFocus('next');
}

function advance() {
  if (game.results.length < ROUND_COUNT) startRound();
  else showEnd();
}

function gameTitle() {
  if (game.mode === 'daily') return `Défi du jour n° ${game.number}`;
  return game.mode === 'easy' ? 'Mode facile' : 'Mode classique';
}

function showEnd() {
  const total = gameTotal();
  stopScore();
  board.reset();
  $('end-title').textContent = pickVerdict(GAME_VERDICTS, total / ROUND_COUNT);
  $('total').textContent = total;
  $('caption').textContent = gameTitle();
  $('share').textContent = 'Partager';
  $('record').classList.remove('new');
  if (game.mode === 'daily') showStreak();
  else if (game.mode === 'duel') showDuelEnd();
  else showRecord(total);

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
  $('details').replaceChildren(...game.picks.map(createCard));
  showScreen($('end'));
  setFocus('end-title');
}

function showRecord(total) {
  const record = progress.saveGame(game.mode, total);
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
  const title = { daily: `défi n° ${game.number}`, easy: 'mode facile', classic: 'mode classique' }[game.mode];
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
  const toPath = (outline) =>
    `M${outline.map((p) => p.map((v) => (v * 100).toFixed(1)).join(' ')).join('L')}Z`;
  element.innerHTML = `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path class="model" d="${toPath(model)}"/>
      ${rival ? `<path class="rival" d="${toPath(rival.trace)}"/>` : ''}
      <path class="trace" d="${toPath(trace)}"/>
    </svg>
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

// Home: records, colored map and progress of the chosen mode.
function renderProgress(mode) {
  const data = progress.read();
  mapMode = mode ?? data.lastMode;
  for (const m of MODES) {
    const { record } = data[m];
    $(`record-${m}`).hidden = record === null;
    $(`record-${m}`).querySelector('b').textContent = record;
    $(`map-${m}`).setAttribute('aria-pressed', m === mapMode);
  }
  const { scores } = data[mapMode];
  const levels = Object.values(scores).map(level);
  const started = MODES.some((m) => Object.keys(data[m].scores).length > 0);
  $('progress-panel').hidden = !started;
  $('rule').hidden = started; // the player already knows the rules
  $('drawn-count').textContent = levels.length;
  for (const segment of $('progress-bar').children) {
    const count = levels.filter((n) => n === segment.dataset.level).length;
    segment.style.width = `${(100 * count) / departments.length}%`;
  }
  $('record-route').hidden = data.routes === 0;
  $('record-route').querySelector('b').textContent = data.routes;
  franceMap?.colorize(scores, started);
  renderDaily();
}

// Daily challenge button: to play, to resume or finished.
function renderDaily() {
  const number = dailyNumber();
  const { results, streak } = progress.getDaily(number);
  const finished = results.length === ROUND_COUNT;
  const total = results.reduce((sum, { score }) => sum + score, 0);
  let text = 'Les mêmes 5 départements pour tous';
  if (finished) text = `Prochain dans ${timeLeft()}`;
  else if (results.length > 0) text = `À reprendre : ${results.length} sur ${ROUND_COUNT}`;
  else if (streak > 0) text = `Série en cours : ${streak} jour${streak > 1 ? 's' : ''}`;
  $('daily-text').textContent = text;
  $('daily-label').textContent = finished ? 'Score' : 'Défi';
  $('daily-value').textContent = finished ? total : `n° ${number}`;
}

function leaveGame() {
  clearTimeout(timer);
  stopScore();
  $('countdown').hidden = true;
  board.reset();
}

function goHome() {
  leaveGame();
  clearUrl();
  $('loading').textContent = '';
  renderProgress();
  showScreen($('home'));
  setFocus('play-daily');
}

$('play-daily').addEventListener('click', openDaily);
$('play-classic').addEventListener('click', () => startGame('classic'));
$('play-easy').addEventListener('click', () => startGame('easy'));
$('play-route').addEventListener('click', () => routeScreen.startRun());
$('play-duel').addEventListener('click', () => askNickname());
$('duel-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const nickname = cleanNickname($('nickname').value);
  $('nickname').value = nickname;
  if (nickname) startDuel(nickname);
  else $('duel-form').reportValidity();
});
$('duel-cancel').addEventListener('click', goHome);
$('reset').addEventListener('click', () => {
  board.reset();
  setFocus('name');
});
$('submit').addEventListener('click', submit);
$('next').addEventListener('click', advance);
$('quit').addEventListener('click', () => {
  // The daily challenge resumes where it was left: nothing to confirm.
  const wouldLose = $('round').hidden
    ? routeScreen.inProgress()
    : game.mode !== 'daily' && game.results.length > 0;
  if (!wouldLose || window.confirm('Quitter la partie en cours ?')) goHome();
});
$('replay').addEventListener('click', () => {
  if (game.mode === 'duel') askNickname();
  else startGame(game.mode);
});
$('share').addEventListener('click', shareGame);
$('route-home').addEventListener('click', goHome);
$('back-home').addEventListener('click', () => {
  const linkLost = game.mode === 'duel' && !game.opponent && !game.sent;
  if (!linkLost || window.confirm("Vous n'avez pas envoyé le lien : ce duel sera perdu. Quitter ?")) goHome();
});
window.addEventListener('hashchange', openLink); // link opened in a tab where the game is already running
for (const mode of MODES) {
  $(`map-${mode}`).addEventListener('click', () => renderProgress(mode));
}
$('clear').addEventListener('click', () => {
  if (!window.confirm('Effacer vos records, votre carte et votre série de défis ?')) return;
  progress.clear();
  renderProgress();
  setFocus('play-daily');
});

// Page left open: the daily challenge and the time left must follow the clock.
function refresh() {
  if (document.hidden || departments.length === 0) return;
  if (!$('home').hidden) renderDaily();
  if (!$('end').hidden && game.mode === 'daily') showStreak();
}
setInterval(refresh, 30000);
document.addEventListener('visibilitychange', refresh);

try {
  departments = await loadDepartments();
  $('play-daily').disabled = false;
  routeScreen = createRouteScreen({
    departments,
    showScreen,
    url: gameUrl,
    getRecord: () => progress.read().routes,
    saveRecord: progress.saveRoutes,
  });
  $('play-route').disabled = false;
  $('play-duel').disabled = false;
  $('play-classic').disabled = false;
  $('play-easy').disabled = false;
  $('loading').textContent = '';
  miniMap = drawMiniMap($('mini-map'), departments);
  franceMap = drawMap($('map'), departments);
  renderProgress();
  openLink();
} catch (error) {
  console.error(error);
  if (departments.length === 0) {
    $('loading').textContent = 'Impossible de charger les départements. Rechargez la page.';
  }
}
