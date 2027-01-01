// Countdown shown in an element, for games with a time limit.

const URGENT = 1 / 3; // the last third of the time stands out...
const MAX_URGENT = 5; // ...up to 5 seconds

// Returns { start, stop }. The element is only visible while the clock is running.
export function createClock(element) {
  let interval = null;

  function stop() {
    clearInterval(interval);
    interval = null;
    element.hidden = true;
  }

  return {
    stop,
    // Calls onEnd() after the given time. 0 second: no limit.
    start(seconds, onEnd) {
      stop();
      if (!seconds) return;
      const end = performance.now() + seconds * 1000;
      const render = () => {
        const left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
        element.textContent = left;
        element.classList.toggle('urgent', left <= Math.min(MAX_URGENT, seconds * URGENT));
        if (left > 0) return;
        stop();
        onEnd();
      };
      render();
      element.hidden = false;
      interval = setInterval(render, 100);
    },
  };
}
