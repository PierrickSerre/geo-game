// Profile page: identity, level, map of the best scores, badges and records.
import { regionShape } from './art.js';
import { dailyNumber } from './daily.js';
import { cleanNickname } from './duel.js';
import { setUpWindow } from './dialog.js';
import { drawMap } from './map.js';
import { BADGES, levelOf } from './profile.js';
import { MODES } from './progress.js';
import { levelShare } from './reward.js';
import { level as scoreLevel } from './score.js';
import { make } from './settings-form.js';

// Drawn with lines, in a 24 x 24 square.
const ICONS = {
  first: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  half: 'M6 21V4h12l-3 4 3 4H6',
  precise: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
  green: 'M4 8h12v12H4zM8 8V4h12v12h-4M7 14l2 2 4-4',
  record: 'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1-5.4-3-5.4 3 1.1-6.1-4.5-4.2 6.1-.8z',
  routes: 'M6 17a2 2 0 1 0 0 4 2 2 0 1 0 0-4M18 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7',
  straight: 'M5 19L19 5M10 5h9v9',
  mysteries: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13M15.5 15.5L21 21',
  flair: 'M13 2L5 14h6l-1 8 8-12h-6z',
  week: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4',
  duel: 'M4 4l11 11M20 4L9 15M4 4v4M4 4h4M20 4v4M20 4h-4M13 17l4-4M11 17l-4-4M16 16l4 4M8 16l-4 4',
  victories: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v5M8 20h8',
};

const $ = (id) => document.getElementById(id);

export function createProfilePage({ progress, profile, duelStore }) {
  let departments = []; // empty while loading
  let playerMap = null;
  let mapMode = null; // scores shown on the map: with or without preview

  const pick = (codes) => (codes === 'all' ? departments : departments.filter(({ code }) => codes.includes(code)));

  // Round picture of a badge.
  function medal({ id, region }) {
    const element = make('span', '', { class: 'medal', 'aria-hidden': 'true' });
    element.innerHTML = region ? regionShape(pick(region)) : `<svg viewBox="0 0 24 24"><path d="${ICONS[id]}"/></svg>`;
    return element;
  }

  // --- Identity ---

  function renderIdentity() {
    const { profile: { xp, avatar } } = profile.read();
    const current = levelOf(xp);
    $('profile-name').textContent = duelStore.getNickname() || 'Mon profil';
    $('profile-title').textContent = current.title;
    $('profile-level').textContent = `Niveau ${current.level}`;
    $('profile-xp').textContent = `${current.gained} / ${current.needed} XP`;
    $('profile-gauge').style.width = `${levelShare(current)}%`;
    if (avatar && departments.length > 0) $('avatar').innerHTML = regionShape(pick([avatar]));
    else $('avatar').innerHTML = '<svg class="person" viewBox="0 0 24 24"><path d="M12 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>';
  }

  function openEditor() {
    const { profile: { avatar } } = profile.read();
    $('edit-nickname').value = duelStore.getNickname();
    $('edit-avatar').replaceChildren(
      make('option', 'Aucun', { value: '' }),
      ...departments.map(({ code, name }) => make('option', `${code} - ${name}`, { value: code })),
    );
    $('edit-avatar').value = avatar ?? '';
    $('profile-edit').showModal();
  }

  $('edit').addEventListener('click', openEditor);
  $('avatar').addEventListener('click', openEditor);
  $('edit-form').addEventListener('submit', (e) => {
    e.preventDefault();
    duelStore.saveNickname(cleanNickname($('edit-nickname').value));
    profile.setAvatar($('edit-avatar').value || null);
    $('profile-edit').close();
    renderIdentity();
  });
  setUpWindow($('profile-edit'), $('edit-cancel'));

  // --- Map, badges and records ---

  function renderMap(mode = null) {
    const data = progress.read();
    mapMode = mode ?? data.lastMode;
    for (const m of MODES) $(`map-${m}`).setAttribute('aria-pressed', m === mapMode);
    const { scores } = data[mapMode];
    const levels = Object.values(scores).map(scoreLevel);
    $('drawn-count').textContent = levels.length;
    for (const segment of $('progress-bar').children) {
      const count = levels.filter((n) => n === segment.dataset.level).length;
      segment.style.width = `${(100 * count) / (departments.length || 96)}%`;
    }
    playerMap?.colorize(scores, true);
  }

  function renderBadges() {
    const data = profile.read();
    const { badges: earned } = data.profile;
    $('badge-count').textContent = `${earned.length} / ${BADGES.length}`;
    if (departments.length === 0) return; // some are drawn from the map
    // Earned ones first.
    const sorted = [...BADGES].sort((a, b) => earned.includes(b.id) - earned.includes(a.id));
    $('badges').replaceChildren(...sorted.map((badge) => {
      const done = earned.includes(badge.id);
      const value = Math.min(badge.count(data), badge.goal);
      const element = make('li', '', done ? { class: 'done' } : {});
      const texts = make('p');
      texts.append(make('strong', badge.name), make('span', badge.text));
      element.append(medal(badge), texts);
      if (done) {
        element.append(make('span', 'Obtenu', { class: 'sr-only' }));
      } else if (badge.goal > 1) {
        const gauge = make('div', '', { class: 'gauge-line' });
        const bar = make('i');
        bar.style.width = `${(100 * value) / badge.goal}%`;
        gauge.append(bar);
        element.append(gauge, make('small', `${value} / ${badge.goal}`));
      }
      return element;
    }));
  }

  function renderRecords() {
    const data = progress.read();
    const number = dailyNumber();
    const { streak } = progress.getDaily(number);
    const { streak: linked } = progress.getDailyRoute(number);
    const { streak: found } = progress.getMystery(number);
    const days = (count) => (count > 1 ? 'jours de suite' : 'jour');
    const records = [
      ['Dessin, sans aperçu', data.classic.record, '/ 500'],
      ['Dessin, avec aperçu', data.easy.record, '/ 500'],
      ['Trajet', data.routes || null, "d'affilée"],
      ['Mystère', data.mystery.record || null, "d'affilée"],
      ['Défi du jour', streak || null, days(streak)],
      ['Trajet du jour', linked || null, days(linked)],
      ['Mystère du jour', found || null, days(found)],
    ];
    $('records').replaceChildren(...records.map(([name, value, unit]) => {
      const row = make('li', name);
      const figure = make('span');
      figure.append(make('b', value ?? '-'), value === null ? '' : ` ${unit}`);
      row.append(figure);
      return row;
    }));
  }

  for (const mode of MODES) $(`map-${mode}`).addEventListener('click', () => renderMap(mode));

  return {
    medal,
    // When the page is first shown: texts on a map are measured.
    draw() {
      playerMap = drawMap($('map'), departments);
    },
    render() {
      renderIdentity();
      renderMap();
      renderBadges();
      renderRecords();
    },
    // Level on the navigation, seen from every page.
    renderLevel() {
      $('nav-level').textContent = levelOf(profile.read().profile.xp).level;
    },
    load(list) {
      departments = list;
    },
  };
}
