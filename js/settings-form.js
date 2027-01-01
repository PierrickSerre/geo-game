// Rows of settings, shared by the pages and the preferences window.
import { SETTINGS } from './settings.js';

// Creates an element with its text and attributes.
export function make(tag, text = '', attributes = {}) {
  const element = document.createElement(tag);
  element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

// One row of choices per setting of the mode, or only for those named. onChange(name) is called after
// each choice.
export function buildSettings(element, settings, mode, onChange = () => {}, names = Object.keys(SETTINGS[mode])) {
  element.replaceChildren(...names.map((name) => {
    const { label, options } = SETTINGS[mode][name];
    // Not a fieldset: Safari cannot lay out its legend on the same line as the choices.
    const group = make('div', '', { 'class': 'setting', 'role': 'radiogroup', 'aria-label': label });
    const choices = make('div', '', { class: 'choices' });
    for (const [value, text] of options) {
      const choice = make('label');
      const input = make('input', '', { type: 'radio', name: `${mode}-${name}`, value });
      input.checked = settings.get(mode)[name] === value;
      input.addEventListener('change', () => {
        settings.set(mode, name, value);
        onChange(name);
      });
      choice.append(input, make('span', text));
      choices.append(choice);
    }
    group.append(make('span', label), choices);
    return group;
  }));
}

// Settings that cannot be changed, those of a received duel.
export function listSettings(element, mode, values) {
  element.replaceChildren(...Object.entries(SETTINGS[mode]).map(([name, { label, options }]) => {
    const row = make('p', label, { class: 'setting' });
    row.append(make('b', options.find(([value]) => value === values[name])[1]));
    return row;
  }));
}
