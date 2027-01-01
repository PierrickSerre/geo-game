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

// Makes a new content noticed: it slides into place, from the left so as not to widen the page.
export function slideIn(element) {
  if (prefersReducedMotion()) return;
  element.animate(
    [{ opacity: 0, transform: 'translateX(-1.5rem)' }, { opacity: 1, transform: 'none' }],
    { duration: 320, easing: 'cubic-bezier(.2, .8, .3, 1)' },
  );
}

// "No": for an answer that cannot be accepted.
export function shake(element) {
  if (prefersReducedMotion()) return;
  element.animate(
    [0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
    { duration: 320, easing: 'ease-out' },
  );
}

// Fast start, soft landing.
export const easeOut = (t) => 1 - (1 - t) ** 3;
