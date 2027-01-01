// Share menu on phones, copy to the clipboard elsewhere. Returns 'shared', 'copied', or null if the
// player cancelled. "copy" replaces the text in the clipboard (a link alone, for instance).
export async function share(text, { copy = text, question = 'Copiez votre résultat :' } = {}) {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.share) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (error) {
      if (error.name === 'AbortError') return null;
    }
  }
  try {
    await navigator.clipboard.writeText(copy);
    return 'copied';
  } catch {
    window.prompt(question, copy);
    return 'shared';
  }
}
