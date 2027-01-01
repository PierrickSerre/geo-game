// Pages of the platform: home and one page per mode. The profile has its own file, and games their own
// screens.
import { overlay, sketch, thumbnail } from './art.js';
import { dailyNumber, pickDaily, timeLeft } from './daily.js';
import { DUEL_MODES } from './duel.js';
import { drawMap, drawRouteMap } from './map.js';
import { createProfilePage } from './profile-page.js';
import { MYSTERY_TRIES } from './progress.js';
import { findNeighbors, shortestPath } from './route.js';
import { compare, level } from './score.js';
import { isRanked } from './settings.js';
import { buildSettings, listSettings, make } from './settings-form.js';

const SOLO_MODES = ['draw', 'route', 'mystery'];
const DAILY_ROUNDS = 5;
const SKETCHED = { draw: '29', duel: '50' }; // departments with a familiar shape
const SAMPLE_ROUTE = ['33', '21'];
const SAMPLE_MYSTERY = { hidden: '43', guesses: [['35', 'cold'], ['51', 'cool'], ['82', 'warm'], ['01', 'hot']] };

const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

// Long and short versions of a text: the style sheet shows one of them.
function fillBoth(element, [long, short]) {
  element.replaceChildren(make('span', long, { class: 'long' }), make('span', short, { class: 'short' }));
}

export function createPages({ progress, settings, profile, duelStore }) {
  const profilePage = createProfilePage({ progress, profile, duelStore });
  let departments = []; // empty while loading
  const illustrated = new Set(); // illustrations already drawn

  // --- Duel ---

  // received: the duel to take up, or null to start one.
  function renderDuel(received) {
    $('duel-title').textContent = received ? `${received.players[0].nickname} vous défie !` : 'Défiez un ami';
    $('duel-play').textContent = received ? 'Relever le défi' : 'Commencer';
    if (received) listSettings($('settings-duel'), 'duel', received);
    else buildSettings($('settings-duel'), settings, 'duel', () => renderDuelMode(null));
    renderDuelMode(received);
  }

  // What depends on the mode of the duel.
  function renderDuelMode(received) {
    const mode = received?.mode ?? settings.get('duel').mode;
    const { start, accept, rule } = DUEL_MODES[mode];
    $('duel-text').textContent = `${received ? accept : start} ${rule}`;
    const rows = $('settings-duel-mode');
    if (received) listSettings(rows, `duel-${mode}`, received.settings);
    else buildSettings(rows, settings, `duel-${mode}`);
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

  // Daily mystery and daily route: a line on the page of their mode, and one on the page of the day.
  // Returns true if today's game is finished.
  function renderDailyLine(mode) {
    const number = dailyNumber();
    const { guesses, streak, finished } = {
      route: progress.getDailyRoute, mystery: progress.getMystery,
    }[mode](number);
    const { name, rule, left, won } = {
      route: {
        name: 'Trajet',
        rule: 'Le même pour tous',
        left: `${plural(guesses.length, 'département')} sur la carte`,
        won: 'Relié',
      },
      mystery: {
        name: 'Mystère',
        rule: `${MYSTERY_TRIES} essais, le même pour tous`,
        left: `${plural(MYSTERY_TRIES - guesses.length, 'essai')} sur ${MYSTERY_TRIES}`,
        won: `Trouvé en ${plural(guesses.length, 'essai')}`,
      },
    }[mode];
    let status = streak > 0 ? `Série en cours : ${plural(streak, 'jour')}` : rule;
    if (finished) status = `${streak > 0 ? won : 'Raté'}. Prochain dans ${timeLeft()}`;
    else if (guesses.length > 0) status = `À reprendre : ${left}`;
    for (const line of document.querySelectorAll(`[data-daily="${mode}"]`)) {
      line.querySelector('strong').textContent = `${name} du jour n° ${number}`;
      line.querySelector('span').textContent = status;
      line.querySelector('button').textContent = finished ? 'Résultat' : guesses.length > 0 ? 'Reprendre' : 'Jouer';
    }
    return finished;
  }

  // --- Home ---

  function renderBadges() {
    const { classic, easy, routes } = progress.read();
    const records = { draw: Math.max(classic.record ?? 0, easy.record ?? 0), route: routes, mystery: 0 };
    for (const [mode, record] of Object.entries(records)) {
      $(`badge-${mode}`).hidden = record === 0;
      $(`badge-${mode}`).textContent = `Record ${record}`;
    }
    // Today's game is waiting.
    for (const [mode, text] of [['route', 'Trajet du jour'], ['mystery', 'Mystère du jour']]) {
      if (renderDailyLine(mode)) continue;
      $(`badge-${mode}`).hidden = false;
      $(`badge-${mode}`).textContent = text;
    }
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
    profile: profilePage.draw,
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
    route() {
      renderDailyLine('route');
      renderRecord('route');
    },
    mystery() {
      renderDailyLine('mystery');
      renderRecord('mystery');
    },
    daily() {
      renderDaily();
      renderDailyLine('route');
      renderDailyLine('mystery');
    },
    duel: renderDuel,
    profile: profilePage.render,
  };

  for (const mode of SOLO_MODES) buildSettings($(`settings-${mode}`), settings, mode, () => renderRecord(mode));

  return {
    medal: profilePage.medal,
    renderLevel: profilePage.renderLevel,
    // Updates a page already on screen. received: for the duel page.
    render(page, received = null) {
      illustrate(page);
      renderers[page](received);
      profilePage.renderLevel();
    },
    // Updates what depends on the time.
    refresh() {
      renderDaily();
      renderDailyLine('route');
      renderDailyLine('mystery');
    },
    // The departments have arrived: games can start.
    load(list) {
      departments = list;
      profilePage.load(list);
      for (const button of document.querySelectorAll('[data-play]')) button.disabled = false;
    },
  };
}
