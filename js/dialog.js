// Windows over the page: confirmation, in the style of the game instead of the browser's, and what
// the other ones share.

const $ = (id) => document.getElementById(id);

// Resolves to true if the player accepts. Escape and a click outside refuse. Asking again while the
// window is open refuses the first question.
let answer = () => {};

export function ask({ title, text, accept, refuse }) {
  const dialog = $('dialog');
  answer(false);
  $('dialog-title').textContent = title;
  $('dialog-text').textContent = text;
  $('dialog-accept').textContent = accept;
  $('dialog-refuse').textContent = refuse;
  return new Promise((resolve) => {
    answer = (accepted) => {
      answer = () => {};
      dialog.close();
      resolve(accepted);
    };
    dialog.showModal();
  });
}

$('dialog-accept').addEventListener('click', () => answer(true));
$('dialog-refuse').addEventListener('click', () => answer(false));
$('dialog').addEventListener('close', () => {
  if (!$('dialog').open) answer(false); // Escape, or the back button of a phone
});
// The content fills the window: a click on the element itself is outside.
$('dialog').addEventListener('click', (e) => {
  if (e.target === $('dialog')) answer(false);
});

// A window closed by its button if it has one, a click outside or the back button of the browser.
export function setUpWindow(dialog, closeButton = null) {
  closeButton?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  window.addEventListener('popstate', () => dialog.close()); // even between entries with the same address
}
