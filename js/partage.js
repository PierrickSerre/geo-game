// Menu de partage sur téléphone, copie dans le presse-papiers ailleurs.
// Renvoie 'partage', 'copie', ou null si le joueur a annulé.
// « copie » remplace le texte dans le presse-papiers (par exemple un lien seul).
export async function envoyer(texte, { copie = texte, question = 'Copiez votre résultat :' } = {}) {
  const tactile = window.matchMedia('(pointer: coarse)').matches;
  if (tactile && navigator.share) {
    try {
      await navigator.share({ text: texte });
      return 'partage';
    } catch (erreur) {
      if (erreur.name === 'AbortError') return null;
    }
  }
  try {
    await navigator.clipboard.writeText(copie);
    return 'copie';
  } catch {
    window.prompt(question, copie);
    return 'partage';
  }
}
