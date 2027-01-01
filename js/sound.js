// Sounds of the game, made by the browser: short wooden notes, like a marimba, without any file to
// load. Phones that can also vibrate do so.
import { easeOut } from './animation.js';

const VOLUME = 0.5;
const DECAY = 0.45; // length of a note, in seconds
const TICK_GAP = 0.08; // between two notes while a score goes up, in seconds

// Notes of each sound: [pitch, start in seconds, volume, length]. Pitches are MIDI numbers (60 is the
// middle C), all in the same scale, so that sounds following each other stay in tune.
export const SOUNDS = {
  // Menus and drawing
  tap: [[79, 0, 0.3, 0.2]],
  start: [[72, 0, 0.3], [79, 0.08, 0.35]],
  stroke: [[76, 0, 0.22, 0.2], [81, 0.06, 0.22, 0.25]],
  refused: [[55, 0, 0.35, 0.18], [55, 0.1, 0.35, 0.18]],
  // Time
  tick: [[84, 0, 0.45, 0.22]],
  go: [[84, 0, 0.35], [91, 0.02, 0.2]],
  timeUp: [[67, 0, 0.45], [64, 0.14, 0.45], [60, 0.28, 0.5, 0.7]],
  // Departments named, on the map
  good: [[76, 0, 0.35], [79, 0.08, 0.4]],
  detour: [[72, 0, 0.35], [69, 0.1, 0.35]],
  far: [[60, 0, 0.4], [55, 0.11, 0.45]],
  hint: [[79, 0, 0.25], [84, 0.07, 0.25], [88, 0.14, 0.25]],
  hot: [[76, 0, 0.4], [79, 0.08, 0.4], [81, 0.16, 0.4]],
  warm: [[72, 0, 0.4], [76, 0.09, 0.4]],
  cool: [[67, 0, 0.4], [67, 0.1, 0.3]],
  cold: [[60, 0, 0.4], [57, 0.11, 0.4]],
  // End of a round
  high: [[72, 0, 0.35], [79, 0, 0.3], [84, 0.07, 0.35], [88, 0.14, 0.4, 0.8]],
  medium: [[72, 0, 0.35], [79, 0.07, 0.35, 0.6]],
  low: [[64, 0, 0.35], [60, 0.1, 0.35, 0.6]],
  success: [[72, 0, 0.35], [76, 0.08, 0.35], [79, 0.16, 0.4], [84, 0.24, 0.45, 0.8]],
  perfect: [
    [72, 0, 0.35], [76, 0.07, 0.35], [79, 0.14, 0.35], [84, 0.21, 0.4], [88, 0.28, 0.4],
    [91, 0.35, 0.45, 1], [79, 0.35, 0.25, 1],
  ],
  fail: [[67, 0, 0.4], [64, 0.15, 0.4], [60, 0.3, 0.4], [57, 0.45, 0.45, 0.9]],
  // End of a game
  end: [[72, 0, 0.35], [76, 0.1, 0.35], [79, 0.2, 0.4, 0.8]],
  victory: [
    [67, 0, 0.35], [72, 0.11, 0.4], [76, 0.22, 0.4], [79, 0.33, 0.45], [76, 0.5, 0.35],
    [72, 0.62, 0.3, 1.1], [79, 0.62, 0.35, 1.1], [84, 0.62, 0.45, 1.1],
  ],
  record: [
    [72, 0, 0.35], [76, 0.08, 0.35], [79, 0.16, 0.35], [84, 0.24, 0.4], [79, 0.36, 0.3],
    [84, 0.44, 0.35], [88, 0.52, 0.4], [91, 0.62, 0.45, 1.2], [84, 0.62, 0.35, 1.2], [76, 0.62, 0.3, 1.2],
  ],
  badge: [[79, 0, 0.35], [86, 0.09, 0.35], [91, 0.18, 0.4, 0.8]],
  defeat: [[67, 0, 0.35], [64, 0.16, 0.35], [62, 0.32, 0.35], [60, 0.48, 0.4, 1]],
};

// In milliseconds: vibration, pause, vibration...
const VIBRATIONS = {
  stroke: 12,
  refused: [25, 40, 25],
  timeUp: 120,
  good: 20,
  far: [30, 40, 30],
  success: [20, 50, 40],
  perfect: [20, 40, 20, 40, 60],
  fail: 90,
  victory: [30, 50, 30, 50, 90],
  record: [30, 50, 30, 50, 90],
  badge: [20, 40, 20],
};

const enabled = { sound: false, vibration: false }; // until the preferences are read
let context = null;
let output = null;
let touched = false; // browsers refuse any sound before a first gesture

// Notes going up with a score (from 0 to 100) shown over the given duration (in seconds), then the
// sound of its level or of the result of the game.
export function scoreNotes(score, duration, level) {
  const notes = [];
  for (let at = 0; at < duration - TICK_GAP && score > 0; at += TICK_GAP) {
    const value = score * easeOut(at / duration);
    notes.push([60 + Math.round(value * 0.24), at, 0.2, 0.16]);
  }
  return [...notes, ...SOUNDS[level].map(([pitch, at, ...rest]) => [pitch, duration + at, ...rest])];
}

// Adds the notes to an audio graph, from the given time.
export function schedule(audio, destination, notes, time) {
  for (const [pitch, at, volume, length = DECAY] of notes) {
    const frequency = 440 * 2 ** ((pitch - 69) / 12);
    // The bar itself, then the brief overtone of the mallet.
    for (const [ratio, share, duration] of [[1, 1, length], [3.95, 0.25, Math.min(0.09, length)]]) {
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      const start = time + at;
      oscillator.frequency.value = frequency * ratio;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(volume * share, start + 0.004);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(envelope).connect(destination);
      oscillator.start(start);
      oscillator.stop(start + duration);
    }
  }
}

function prepare() {
  if (!context) {
    // On iPhones: respects the silent switch, and does not stop the player's music.
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    context = new AudioContext();
    output = context.createDynamicsCompressor(); // notes played together never saturate
    output.connect(context.destination);
  }
  // Refused without any audio output: the next sound tries again.
  if (context.state !== 'running') context.resume().catch(() => {});
}

// Returns a function that cuts the sound.
function playNotes(notes) {
  if (!enabled.sound || !touched || document.hidden) return () => {};
  try {
    prepare();
    const group = context.createGain();
    group.gain.value = VOLUME;
    group.connect(output);
    schedule(context, group, notes, context.currentTime + 0.01);
    return () => group.gain.setTargetAtTime(0, context.currentTime, 0.02);
  } catch {
    return () => {}; // no audio on this device: the game goes on
  }
}

// name: one of SOUNDS. delay: in seconds.
export function playSound(name, delay = 0) {
  if (enabled.vibration && touched && VIBRATIONS[name]) navigator.vibrate?.(VIBRATIONS[name]);
  return playNotes(SOUNDS[name].map(([pitch, at, ...rest]) => [pitch, at + delay, ...rest]));
}

export const playScore = (score, duration, level) => playNotes(scoreNotes(score, duration, level));

export function enableSound({ sound, vibration }) {
  enabled.sound = sound;
  enabled.vibration = vibration;
}

// Once, when the page starts: waits for the first gesture, and gives a sound to links and buttons.
export function listenToPlayer() {
  for (const type of ['click', 'keydown', 'pointerup']) {
    document.addEventListener(type, () => { touched = true; }, { capture: true });
  }
  document.addEventListener('click', (e) => {
    const element = e.target.closest?.('a, button, .choices input');
    // These already have the sound of what they do.
    if (!element || element.matches('#submit, #route-hint, .route-form button')) return;
    playSound(element.matches('.play') ? 'start' : 'tap');
  }, { capture: true });
  // Nothing runs in the background.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) context?.suspend();
  });
}
