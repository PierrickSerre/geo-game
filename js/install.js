// The game as an app: playable offline (see sw.js), and installed from the home page.

const $ = (id) => document.getElementById(id);

// Call it early: the browser says only once that the game can be installed.
export function offerInstall() {
  let invitation = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // our own button instead
    invitation = e;
    $('install').hidden = false;
  });
  window.addEventListener('appinstalled', () => { $('install').hidden = true; });

  $('install-button').addEventListener('click', async () => {
    await invitation.prompt();
    // An invitation is used only once: the browser sends another one if it is declined.
    $('install').hidden = true;
  });

  // iPhone and iPad have no such button: only the share menu installs. standalone is theirs only, and
  // true in the installed game.
  if (navigator.standalone === false && window.matchMedia('(pointer: coarse)').matches) {
    $('install-text').textContent = "Touchez Partager, puis « Sur l'écran d'accueil ». Votre progression y repart de zéro.";
    $('install-button').hidden = true;
    $('install').hidden = false;
  }
}

// Not on a local server: the files being edited would come from the cache.
export function enableOffline() {
  if (!('serviceWorker' in navigator) || window.location.protocol !== 'https:') return;
  navigator.serviceWorker.register('sw.js').catch(() => {}); // the game still works online
}
