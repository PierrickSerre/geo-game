// Pages of the platform: home, one page per mode and the player's map. Games have their own screens.
import { overlay, sketch, thumbnail } from './art.js';
import { dailyNumber, pickDaily, timeLeft } from './daily.js';
import { drawMap, drawRouteMap } from './map.js';
import { MODES } from './progress.js';
import { findNeighbors, shortestPath } from './route.js';
import { compare, level } from './score.js';
import { isRanked, SETTINGS } from './settings.js';

const DAILY_ROUNDS = 5;
const SKETCHED = { draw: '29', duel: '50' }; // departments with a familiar shape
const SAMPLE_ROUTE = ['33', '21'];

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
  const illustrated = new Set(); // pages whose illustrations are ready

  // --- Settings ---

  function buildSettings(mode) {
    $(`settings-${mode}`).replaceChildren(...Object.entries(SETTINGS[mode])
      .map(([name, { label, options }]) => {
        const group = make('fieldset');
        const choices = make('div', '', { class: 'choices' });
        for (const [value, text] of options) {
          const choice = make('label');
          const input = make('input', '', { type: 'radio', name: `${mode}-${name}`, value });
          input.checked = settings.get(mode)[name] === value;
          input.addEventListener('change', () => {
            settings.set(mode, name, value);
            renderRecord(mode);
          });
          choice.append(input, make('span', text));
          choices.append(choice);
        }
        group.append(make('legend', label), choices);
        return group;
      }));
  }

  // Record played for with the current settings, if they allow one.
  function renderRecord(mode) {
    const values = settings.get(mode);
    const data = progress.read();
    let text = 'Partie libre : ne compte pas pour le record.';
    if (isRanked(mode, values)) {
      const record = mode === 'route' ? data.routes : data[values.preview ? 'easy' : 'classic'].record;
      const shown = mode === 'route' ? `${plural(record, 'trajet')} d'affilée` : `${record} / 500`;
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

  // --- Home and player's map ---

  function renderBadges() {
    const { classic, easy, routes } = progress.read();
    const records = { draw: Math.max(classic.record ?? 0, easy.record ?? 0), route: routes };
    for (const [mode, record] of Object.entries(records)) {
      $(`badge-${mode}`).hidden = record === 0;
      $(`badge-${mode}`).textContent = `Record ${record}`;
    }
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
    const { streak } = dailyState();
    const records = [
      ['Dessin, sans aperçu', data.classic.record, '/ 500'],
      ['Dessin, avec aperçu', data.easy.record, '/ 500'],
      ['Trajet', data.routes || null, "d'affilée"],
      ['Défi du jour', streak || null, streak > 1 ? 'jours de suite' : 'jour'],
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

  const illustrations = {
    home() {
      drawMap($('hero-map'), departments);
      $('card-draw').innerHTML = sketch(outlineOf(SKETCHED.draw));
      $('card-duel').innerHTML = sketch(outlineOf(SKETCHED.duel), true);
      drawSampleRoute($('card-route'));
      // Close-up on the route, with some room around.
      const { x, y, width, height } = $('card-route').querySelector('.route-line').getBBox();
      $('card-route').setAttribute('viewBox', [x - 60, y - 75, width + 120, height + 150].join(' '));
    },
    draw: () => { $('art-draw').innerHTML = sketch(outlineOf(SKETCHED.draw)); },
    duel: () => { $('art-duel').innerHTML = sketch(outlineOf(SKETCHED.duel), true); },
    route: () => drawSampleRoute($('art-route')),
    daily: () => {},
    map: () => { playerMap = drawMap($('map'), departments); },
  };

  function illustrate(page) {
    if (departments.length === 0 || illustrated.has(page)) return;
    illustrated.add(page);
    illustrations[page]();
  }

  const renderers = {
    home() {
      renderDaily();
      renderBadges();
    },
    draw: () => renderRecord('draw'),
    route: () => renderRecord('route'),
    daily: renderDaily,
    duel: () => {},
    map: () => renderMap(),
  };

  for (const mode of Object.keys(SETTINGS)) buildSettings(mode);
  for (const mode of MODES) $(`map-${mode}`).addEventListener('click', () => renderMap(mode));

  return {
    // Updates a page already on screen.
    render(page) {
      illustrate(page);
      renderers[page]();
    },
    renderDaily,
    // The departments have arrived: games can start.
    load(list) {
      departments = list;
      for (const button of document.querySelectorAll('[data-play]')) button.disabled = false;
    },
  };
}
