// Input of a department by its name or number, with suggestions. Shared by the map modes.
import { search } from './route.js';

const MAX_SUGGESTIONS = 5;

// form holds the text field, the list of suggestions and the submit button. isNamed(code): already
// played, no longer suggested. onPick(code) and onUnknown(message): what the player entered.
export function createDepartmentField(form, departments, { isNamed, onPick, onUnknown }) {
  const field = form.querySelector('input');
  const list = form.querySelector('ul');
  let suggestions = [];
  let highlighted = -1; // suggestion highlighted with the keyboard

  function clear() {
    field.value = '';
    suggest();
  }

  function suggest() {
    const longEnough = field.value.trim().length > 1;
    suggestions = longEnough
      ? search(departments, field.value).suggestions.filter(({ code }) => !isNamed(code))
        .slice(0, MAX_SUGGESTIONS)
      : [];
    highlighted = -1;
    list.replaceChildren(...suggestions.map(({ code, name }, i) => {
      const element = document.createElement('li');
      const plate = document.createElement('span');
      element.id = `${list.id}-${i}`;
      element.setAttribute('role', 'option');
      plate.className = 'plate';
      plate.textContent = code;
      element.append(plate, name);
      element.addEventListener('click', () => onPick(code));
      return element;
    }));
    renderHighlight();
  }

  function renderHighlight() {
    list.hidden = suggestions.length === 0;
    field.setAttribute('aria-expanded', !list.hidden);
    [...list.children].forEach((element, i) => element.setAttribute('aria-selected', i === highlighted));
    if (highlighted >= 0) field.setAttribute('aria-activedescendant', `${list.id}-${highlighted}`);
    else field.removeAttribute('aria-activedescendant');
  }

  function submit() {
    if (highlighted >= 0) {
      onPick(suggestions[highlighted].code);
      return;
    }
    if (!field.value.trim()) return;
    const { exact, suggestions: found } = search(departments, field.value);
    if (exact) onPick(exact.code);
    else onUnknown(found.length > 0 ? 'Plusieurs départements possibles : précisez.' : 'Département inconnu.');
  }

  field.addEventListener('input', suggest);
  field.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') {
      suggestions = [];
      highlighted = -1;
      renderHighlight();
    } else if (step && suggestions.length > 0) {
      e.preventDefault();
      // -1: no suggestion highlighted, back to the input.
      const count = suggestions.length + 1;
      highlighted = ((highlighted + 1 + step + count) % count) - 1;
      renderHighlight();
    }
  });
  // Tapping a suggestion or the button must not close the phone keyboard.
  for (const element of [list, form.querySelector('button')]) {
    element.addEventListener('mousedown', (e) => e.preventDefault());
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });

  return {
    clear,
    focus: () => field.focus({ preventScroll: true }),
  };
}

// On phones, the keyboard would hide the map before the player has seen it: the title gets the focus
// instead of the field.
export function focusFirst(field, title) {
  if (window.matchMedia('(pointer: coarse)').matches) title.focus({ preventScroll: true });
  else field.focus();
}
