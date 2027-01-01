// Small animations, skipped when the player or the system asks for reduced motion.

let reduced = false; // choice of the player

export const prefersReducedMotion = () =>
  reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function setReducedMotion(value) {
  reduced = value;
  document.documentElement.toggleAttribute('data-reduced-motion', value); // for the style sheet
}

// Calls onFrame(progress), from 0 to 1, over the given duration (in ms). Returns a function that
// stops the animation.
export function animate(duration, onFrame) {
  if (prefersReducedMotion()) {
    onFrame(1);
    return () => {};
  }
  let start = null;
  let frame = requestAnimationFrame(function step(time) {
    start ??= time;
    const progress = Math.min(1, (time - start) / duration);
    frame = progress < 1 ? requestAnimationFrame(step) : null;
    onFrame(progress);
  });
  return () => cancelAnimationFrame(frame);
}

// Fast start, soft landing.
export const easeOut = (t) => 1 - (1 - t) ** 3;
