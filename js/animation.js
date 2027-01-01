// Small animations, skipped when the system asks for reduced motion.

export const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
