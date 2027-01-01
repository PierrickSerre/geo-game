// Petites animations, désactivées si le système demande de les réduire.

export const animationsReduites = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Appelle surImage(avancement), de 0 à 1, pendant la durée donnée (en ms).
// Renvoie une fonction qui interrompt l'animation.
export function animer(duree, surImage) {
  if (animationsReduites()) {
    surImage(1);
    return () => {};
  }
  let debut = null;
  let image = requestAnimationFrame(function avancer(instant) {
    debut ??= instant;
    const avancement = Math.min(1, (instant - debut) / duree);
    image = avancement < 1 ? requestAnimationFrame(avancer) : null;
    surImage(avancement);
  });
  return () => cancelAnimationFrame(image);
}

// Départ rapide, arrivée douce.
export const adoucir = (t) => 1 - (1 - t) ** 3;
