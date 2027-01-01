// Pages of the platform: home, one page per mode and the player's map. Games have their own screens.
import { overlay, sketch, thumbnail } from './art.js';
import { dailyNumber, pickDaily, timeLeft } from './daily.js';
import { DUEL_MODES } from './duel.js';
import { drawMap, drawRouteMap } from './map.js';
import { MODES, MYSTERY_TRIES } from './progress.js';
import { findNeighbors, shortestPath } from './route.js';
import { compare, level } from './score.js';
import { isRanked, SETTINGS } from './settings.js';

const SOLO_MODES = ['draw', 'route', 'mystery'];
const DAILY_ROUNDS = 5;
const SKETCHED = { draw: '29', duel: '50' }; // departments with a familiar shape
const SAMPLE_ROUTE = ['33', '21'];
const SAMPLE_MYSTERY = { hidden: '43', guesses: [['35', 'cold'], ['51', 'cool'], ['82', 'warm'], ['01', 'hot']] };

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

// Creates an element with its text and attributes.
function make(tag, text = '', attributes = {}) {
  const element = document.createElement(tag);
  element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

// Long and short versions of a text: the style sheet shows one of them.
function fillBoth(element, [long, short]) {
  element.replaceChildren(make('span', long, { class: 'long' }), make('span', short, { class: 'short' }));
}

export function createPages({ progress, settings }) {
  let departments = []; // empty while loading
  let mapMode = null;   // mode whose scores are shown on the player's map
  let playerMap = null;
  const illustrated = new Set(); // illustrations already drawn

  // --- Settings ---

  // One row of choices per setting. onChange() is called after each choice.
  function buildSettings(element, mode, onChange = () => {}) {
    element.replaceChildren(...Object.entries(SETTINGS[mode])
      .map(([name, { label, options }]) => {
        const group = make('fieldset');
        const choices = make('div', '', { class: 'choices' });
        for (const [value, text] of options) {
          const choice = make('label');
          const input = make('input', '', { type: 'radio', name: `${mode}-${name}`, value });
          input.checked = settings.get(mode)[name] === value;
          input.addEventListener('change', () => {
            settings.set(mode, name, value);
            onChange();
          });
          choice.append(input, make('span', text));
          choices.append(choice);
        }
        group.append(make('legend', label), choices);
        return group;
      }));
  }

  // Settings of a received duel, which cannot be changed.
  function listSettings(element, mode, values) {
    element.replaceChildren(...Object.entries(SETTINGS[mode]).map(([name, { label, options }]) => {
      const row = make('p', label, { class: 'setting' });
      row.append(make('b', options.find(([value]) => value === values[name])[1]));
      return row;
    }));
  }

  // --- Duel ---

  // received: the duel to take up, or null to start one.
  function renderDuel(received) {
    $('duel-title').textContent = received ? `${received.players[0].nickname} vous défie !` : 'Défiez un ami';
    $('duel-play').textContent = received ? 'Relever le défi' : 'Commencer';
    if (received) listSettings($('settings-duel'), 'duel', received);
    else buildSettings($('settings-duel'), 'duel', () => renderDuelMode(null));
    renderDuelMode(received);
  }

  // What depends on the mode of the duel.
  function renderDuelMode(received) {
    const mode = received?.mode ?? settings.get('duel').mode;
    const { start, accept, rule } = DUEL_MODES[mode];
    $('duel-text').textContent = `${received ? accept : start} ${rule}`;
    const rows = $('settings-duel-mode');
    if (received) listSettings(rows, `duel-${mode}`, received.settings);
    else buildSettings(rows, `duel-${mode}`);
    for (const m of SOLO_MODES) $(`art-duel-${m}`).toggleAttribute('hidden', m !== mode);
    illustrate(`duel-${mode}`);
  }

  // Record played for with the current settings, if they allow one.
  function renderRecord(mode) {
    const values = settings.get(mode);
    const data = progress.read();
    let text = 'Partie libre : ne compte pas pour le record.';
    if (isRanked(mode, values)) {
      const drawing = data[values.preview ? 'easy' : 'classic'].record;
      const [record, shown] = {
        draw: [drawing, `${drawing} / 500`],
        route: [data.routes, `${plural(data.routes, 'trajet')} d'affilée`],
        mystery: [data.mystery.record, `${plural(data.mystery.record, 'mystère')} d'affilée`],
      }[mode];
      text = record ? `Record : ${shown}` : 'Pas encore de record.';
    }
    $(`record-${mode}`).textContent = text;
  }

  // --- Daily challenge ---

  function dailyState() {
    const number = dailyNumber();
    const { results, streak } = progress.getDaily(number);
    return {
      number,
      results,
      streak,
      finished: results.length === DAILY_ROUNDS,
      total: results.reduce((sum, { score }) => sum + score, 0),
    };
  }

  // Texts of the challenge, on the home page and on its own page.
  function renderDaily() {
    const { number, results, streak, finished, total } = dailyState();
    // Each text has a short version, for the home page on phones.
    let status = ['Un nouveau défi chaque jour.', `${DAILY_ROUNDS} départements à dessiner`];
    let action = ['Jouer le défi', 'Jouer'];
    if (finished) {
      status = [`Score : ${total} / 500. Prochain défi dans ${timeLeft()}.`, `${total} / 500, à demain !`];
      action = ['Voir mon résultat', 'Résultat'];
    } else if (results.length > 0) {
      status = [`À reprendre : ${plural(results.length, 'dessin')} sur ${DAILY_ROUNDS}.`,
        `${plural(results.length, 'dessin')} sur ${DAILY_ROUNDS}`];
      action = ['Reprendre le défi', 'Reprendre'];
    }
    for (const page of ['home', 'daily']) $(`${page}-daily-number`).textContent = `Défi du jour n° ${number}`;
    $('daily-daily-status').textContent = status[0];
    $('daily-daily-play').textContent = action[0];
    // The page of the challenge already explains the rules, the home page does not.
    if (results.length === 0) status[0] = `Dessinez ${DAILY_ROUNDS} départements, les mêmes pour tous. ${status[0]}`;
    fillBoth($('home-daily-status'), status);
    fillBoth($('home-daily-play'), action);
    $('daily-streak').textContent = streak > 0 ? `Série en cours : ${plural(streak, 'jour')}` : '';
    renderDailyCards(number, results);
  }

  // One card per department: the drawing once played, a question mark before.
  function renderDailyCards(number, results) {
    if (departments.length === 0) return;
    const picks = pickDaily(departments, number, DAILY_ROUNDS);
    $('daily-cards').replaceChildren(...picks.map(({ outline }, i) => {
      const card = make('li');
      if (results[i]) {
        const { trace, score } = results[i];
        card.innerHTML = thumbnail(overlay(compare(trace, outline)));
        card.append(make('strong', score, { 'data-level': level(score) }));
      } else {
        card.append(make('span', '?'));
      }
      return card;
    }));
  }

  // Daily mystery, on the page of the mode.
  function renderMystery() {
    const number = dailyNumber();
    const { guesses, streak } = progress.getMystery(number);
    const finished = progress.read().mystery.lastPlayed === number;
    let status = streak > 0 ? `Série en cours : ${plural(streak, 'jour')}` : `${MYSTERY_TRIES} essais, le même pour tous`;
    if (finished) status = `${streak > 0 ? `Trouvé en ${plural(guesses.length, 'essai')}` : 'Raté'}. Prochain dans ${timeLeft()}`;
    else if (guesses.length > 0) status = `À reprendre : ${plural(MYSTERY_TRIES - guesses.length, 'essai')} sur ${MYSTERY_TRIES}`;
    $('mystery-daily-number').textContent = `Mystère du jour n° ${number}`;
    $('mystery-daily-status').textContent = status;
    $('play-mystery-daily').textContent = finished ? 'Résultat' : guesses.length > 0 ? 'Reprendre' : 'Jouer';
    return finished;
  }

  // --- Home and player's map ---

  function renderBadges() {
    const { classic, easy, routes } = progress.read();
    const records = { draw: Math.max(classic.record ?? 0, easy.record ?? 0), route: routes };
    for (const [mode, record] of Object.entries(records)) {
      $(`badge-${mode}`).hidden = record === 0;
      $(`badge-${mode}`).textContent = `Record ${record}`;
    }
    $('badge-mystery').hidden = renderMystery(); // today's mystery is waiting
    $('badge-mystery').textContent = 'Mystère du jour';
  }

  function renderMap(mode = null) {
    const data = progress.read();
    mapMode = mode ?? data.lastMode;
    for (const m of MODES) $(`map-${m}`).setAttribute('aria-pressed', m === mapMode);
    const { scores } = data[mapMode];
    const levels = Object.values(scores).map(level);
    $('drawn-count').textContent = levels.length;
    for (const segment of $('progress-bar').children) {
      const count = levels.filter((n) => n === segment.dataset.level).length;
      segment.style.width = `${(100 * count) / (departments.length || 96)}%`;
    }
    const { number, streak } = dailyState();
    const { streak: found } = progress.getMystery(number);
    const records = [
      ['Dessin, sans aperçu', data.classic.record, '/ 500'],
      ['Dessin, avec aperçu', data.easy.record, '/ 500'],
      ['Trajet', data.routes || null, "d'affilée"],
      ['Mystère', data.mystery.record || null, "d'affilée"],
      ['Défi du jour', streak || null, streak > 1 ? 'jours de suite' : 'jour'],
      ['Mystère du jour', found || null, found > 1 ? 'jours de suite' : 'jour'],
    ];
    $('records').replaceChildren(...records.map(([name, value, unit]) => {
      const row = make('li', name);
      const figure = make('span');
      figure.append(make('b', value ?? '-'), value === null ? '' : ` ${unit}`);
      row.append(figure);
      return row;
    }));
    playerMap?.colorize(scores, true);
  }

  // --- Illustrations, drawn when the page is first shown: texts on a map are measured ---

  const outlineOf = (code) => departments.find((d) => d.code === code).outline;

  function drawSampleRoute(svg) {
    const [start, end] = SAMPLE_ROUTE;
    const steps = shortestPath(findNeighbors(departments), start, end);
    const map = drawRouteMap(svg, departments);
    map.prepare(start, end);
    for (const code of steps.slice(1, -1)) map.mark(code, 'good');
    map.drawRoute(steps);
  }

  // Some guesses around a hidden department.
  function drawSampleMystery(svg) {
    const map = drawRouteMap(svg, departments);
    for (const [code, state] of SAMPLE_MYSTERY.guesses) map.mark(code, state, '');
    map.mark(SAMPLE_MYSTERY.hidden, 'end', '?');
  }

  const illustrations = {
    home() {
      drawMap($('hero-map'), departments);
      $('card-draw').innerHTML = sketch(outlineOf(SKETCHED.draw));
      $('card-duel').innerHTML = sketch(outlineOf(SKETCHED.duel), true);
      drawSampleMystery($('card-mystery'));
      // Close-up on the hidden department.
      const hidden = $('card-mystery').querySelector(`.step[data-code="${SAMPLE_MYSTERY.hidden}"]`).getBBox();
      $('card-mystery').setAttribute('viewBox', [hidden.x - 190, hidden.y - 130, hidden.width + 380, hidden.height + 260].join(' '));
      drawSampleRoute($('card-route'));
      // Close-up on the route, with some room around.
      const { x, y, width, height } = $('card-route').querySelector('.route-line').getBBox();
      $('card-route').setAttribute('viewBox', [x - 60, y - 75, width + 120, height + 150].join(' '));
    },
    draw: () => { $('art-draw').innerHTML = sketch(outlineOf(SKETCHED.draw)); },
    'duel-draw': () => { $('art-duel-draw').innerHTML = sketch(outlineOf(SKETCHED.duel), true); },
    'duel-route': () => drawSampleRoute($('art-duel-route')),
    'duel-mystery': () => drawSampleMystery($('art-duel-mystery')),
    route: () => drawSampleRoute($('art-route')),
    mystery: () => drawSampleMystery($('art-mystery')),
    map: () => { playerMap = drawMap($('map'), departments); },
  };

  // name: a page, or a mode of the duel page.
  function illustrate(name) {
    if (departments.length === 0 || illustrated.has(name) || !illustrations[name]) return;
    illustrated.add(name);
    illustrations[name]();
  }

  const renderers = {
    home() {
      renderDaily();
      renderBadges();
    },
    draw: () => renderRecord('draw'),
    route: () => renderRecord('route'),
    mystery() {
      renderMystery();
      renderRecord('mystery');
    },
    daily: renderDaily,
    duel: renderDuel,
    map: () => renderMap(),
  };

  for (const mode of SOLO_MODES) buildSettings($(`settings-${mode}`), mode, () => renderRecord(mode));
  for (const mode of MODES) $(`map-${mode}`).addEventListener('click', () => renderMap(mode));

  return {
    // Updates a page already on screen. received: for the duel page.
    render(page, received = null) {
      illustrate(page);
      renderers[page](received);
    },
    // Updates what depends on the time.
    refresh() {
      renderDaily();
      renderMystery();
    },
    // The departments have arrived: games can start.
    load(list) {
      departments = list;
      for (const button of document.querySelectorAll('[data-play]')) button.disabled = false;
    },
  };
}
