// Navigation through the URL: "#/draw" is a page, "#/draw/play" a game started from it and
// "#duel=..." a duel. The back button of the browser therefore goes back to the previous page, or
// leaves the game.

export const PAGES = ['home', 'draw', 'route', 'mystery', 'daily', 'duel', 'profile'];

export const pageHash = (page) => (page === 'home' ? '#/' : `#/${page}`);

// Returns { duel, playing } or { page, playing }.
export function readHash(hash) {
  const parameters = new URLSearchParams(hash.slice(1));
  const duel = parameters.get('duel');
  if (duel !== null) return { duel, playing: parameters.has('play') };
  const [, name, play] = hash.split('/');
  const page = name === 'map' ? 'profile' : name; // former address
  return { page: PAGES.includes(page) ? page : 'home', playing: play === 'play' };
}

// open(target): shows what readHash() returned. canLeave(): asks the player if needed, and resolves to
// false to stay in the game.
export function createNavigation({ open, canLeave }) {
  let gameHash = null; // history entry of the current game, or null
  let origin = null;   // the entry before it
  let asking = false;  // waiting for the player's answer

  const replace = (hash) => window.history.replaceState(null, '', hash);

  async function read() {
    if (asking) return; // the address is read again after the answer
    if (gameHash !== null) {
      if (window.location.hash === gameHash) return;
      asking = true;
      const leaving = await canLeave();
      asking = false;
      if (!leaving) {
        if (window.location.hash !== gameHash) window.history.pushState(null, '', gameHash);
        return;
      }
      gameHash = null;
    }
    const target = readHash(window.location.hash);
    // Page reloaded during a game, or "forward" button: the game no longer exists.
    if (target.playing) {
      replace(target.duel === undefined ? pageHash(target.page) : `#duel=${target.duel}`);
    }
    open(target);
  }

  window.addEventListener('hashchange', read);

  return {
    read,
    // Adds the history entry of a game. Playing again keeps the same one.
    startGame(hash) {
      if (gameHash === null) {
        origin = window.location.hash || pageHash('home');
        window.history.pushState(null, '', hash);
      } else {
        replace(hash);
      }
      gameHash = window.location.hash;
    },
    // Changes the address of the current game, without leaving it.
    renameGame(hash) {
      replace(hash);
      gameHash = window.location.hash;
    },
    // Leaves without asking: for the given page, or the one where the game was started.
    leave(page = null) {
      const started = gameHash !== null;
      gameHash = null;
      if (started && (page === null || pageHash(page) === origin)) {
        window.history.back(); // read() opens the page
      } else {
        replace(pageHash(page ?? 'home'));
        open({ page: page ?? 'home' });
      }
    },
  };
}
