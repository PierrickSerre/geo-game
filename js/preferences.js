// Preferences window: sound, vibrations and animations. They apply to the whole game.
import { setReducedMotion } from './animation.js';
import { buildSettings } from './settings-form.js';
import { enableSound, playSound } from './sound.js';

const $ = (id) => document.getElementById(id);

export function createPreferences(settings) {
  const dialog = $('preferences');
  const matches = (query) => window.matchMedia(query).matches;

  // Only what this device can do. When the system already asks for reduced motion, it decides.
  const available = () => [
    'sound',
    'vibrate' in navigator && matches('(pointer: coarse)') && 'vibration',
    !matches('(prefers-reduced-motion: reduce)') && 'motion',
  ].filter(Boolean);

  function apply() {
    const { sound, vibration, motion } = settings.get('app');
    enableSound({ sound: Boolean(sound), vibration: Boolean(vibration) && available().includes('vibration') });
    setReducedMotion(!motion);
  }

  $('preferences-open').addEventListener('click', () => {
    buildSettings($('settings-app'), settings, 'app', (name) => {
      apply();
      if (name !== 'motion') playSound('success'); // a sample, silent when just turned off
    }, available());
    dialog.showModal();
  });
  $('preferences-close').addEventListener('click', () => dialog.close());
  // The content fills the window: a click on the element itself is outside.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  window.addEventListener('hashchange', () => dialog.close()); // back button

  apply();
}
