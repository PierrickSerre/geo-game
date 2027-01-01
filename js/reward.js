// What a game gives: notifications for badges and levels, and the experience line of the result.
import { levelOf } from './profile.js';
import { make } from './settings-form.js';
import { playSound } from './sound.js';

const DELAY = 900;     // after the sound of the result, in milliseconds
const DURATION = 3200; // of a notification

const waiting = [];
let busy = false;

// One at a time. picture: element shown on the left.
export function notify(picture, title, text) {
  waiting.push([picture, title, text]);
  if (!busy) setTimeout(showNext, DELAY);
  busy = true;
}

function showNext() {
  const box = document.getElementById('notification');
  const next = waiting.shift();
  busy = next !== undefined;
  if (!next) {
    box.replaceChildren();
    return;
  }
  const [picture, title, text] = next;
  const content = make('div', '', { class: 'notification-content' });
  const texts = make('p');
  texts.append(make('strong', title), make('span', text));
  content.append(picture, texts);
  box.replaceChildren(content);
  playSound('badge');
  setTimeout(showNext, DURATION);
}

// Share of the level already done, in percent.
export const levelShare = ({ gained, needed }) => Math.round((100 * gained) / needed);

// "+85 XP, Niveau 4" and a gauge that fills up. Hidden if the game gave nothing.
export function showEarned(element, { from, to }) {
  element.hidden = to <= from;
  if (element.hidden) return;
  const [before, after] = [levelOf(from), levelOf(to)];
  const gauge = make('div', '', { class: 'gauge-line' });
  const bar = make('i');
  gauge.append(bar);
  bar.style.width = `${levelShare(after)}%`;
  bar.style.setProperty('--from', `${after.level > before.level ? 0 : levelShare(before)}%`);
  element.replaceChildren(make('b', `+${to - from} XP`), gauge, make('span', `Niveau ${after.level}`));
}
