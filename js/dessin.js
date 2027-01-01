// Zone de dessin : saisie d'un contour en un seul trait, à la souris ou au doigt.
import { adoucir, animer } from './animation.js';

// Les points sont stockés entre 0 et 1 (fraction du côté du canvas, qui est
// carré) : le tracé survit ainsi à un redimensionnement ou à une rotation.
const DISTANCE_MIN = 0.003; // écart minimal entre deux points enregistrés
const TAILLE_MIN = 0.08;    // en dessous, le tracé est ignoré (clic, geste raté)
const EPAISSEUR = 4;        // en pixels CSS
const DUREE_RECADRAGE = 450; // le tracé se recadre, en millisecondes
const DUREE_REVELATION = 1100; // puis le vrai contour se dessine

// États possibles, transmis à surChangement :
// 'vide', 'en-cours', 'termine', 'trop-petit' (tracé ignoré, zone vidée)
export function creerZoneDessin(canvas, surChangement = () => {}) {
  const ctx = canvas.getContext('2d');
  const style = getComputedStyle(canvas);
  let points = [];
  let modele = null;   // contour affiché sous le tracé, ou null
  let adverse = null;  // dessin de l'adversaire en duel, ou null
  let avanceModele = 1; // part du modèle déjà dessinée, de 0 à 1
  let etat = 'vide';
  let pointeur = null; // identifiant du doigt ou de la souris en train de dessiner
  let interrompre = () => {}; // arrête l'animation en cours

  function changerEtat(nouvelEtat) {
    etat = nouvelEtat;
    dessiner();
    surChangement(etat);
  }

  function dessiner() {
    const cote = canvas.clientWidth;
    if (cote === 0) return; // canvas masqué : redessiné dès qu'il réapparaît
    const echelle = canvas.width / cote;
    ctx.setTransform(echelle, 0, 0, echelle, 0, 0);
    ctx.clearRect(0, 0, cote, cote);
    if (modele && avanceModele > 0) {
      const visible = modele.slice(0, Math.ceil(modele.length * avanceModele));
      tracer(visible, '--modele', avanceModele === 1);
    }
    if (adverse && avanceModele === 1) tracer(adverse, '--adverse', true);
    if (points.length > 0) tracer(points, '--trace', etat === 'termine');
    if (etat === 'en-cours') marquerDepart();
  }

  // couleur : variable CSS du trait ; celle du fond a le suffixe « -fond ».
  function tracer(contour, couleur, ferme) {
    const cote = canvas.clientWidth;
    ctx.beginPath();
    for (const [x, y] of contour) ctx.lineTo(x * cote, y * cote);
    if (ferme) {
      ctx.closePath();
      ctx.fillStyle = style.getPropertyValue(`${couleur}-fond`);
      ctx.fill();
    }
    ctx.strokeStyle = style.getPropertyValue(couleur);
    ctx.lineWidth = EPAISSEUR;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Repère du point de départ, pour aider à refermer la forme.
  function marquerDepart() {
    const cote = canvas.clientWidth;
    ctx.beginPath();
    ctx.arc(points[0][0] * cote, points[0][1] * cote, EPAISSEUR * 1.75, 0, 2 * Math.PI);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.stroke();
  }

  // Adapte la résolution interne du canvas à sa taille et à la densité d'écran.
  function ajusterTaille() {
    const cote = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1));
    if (cote === 0) return; // canvas masqué
    if (canvas.width !== cote || canvas.height !== cote) {
      canvas.width = cote;
      canvas.height = cote;
    }
    dessiner();
  }

  function ajouterPoint(evenement) {
    const cadre = canvas.getBoundingClientRect();
    // Un trait qui sort du cadre longe le bord.
    const borner = (v) => Math.min(1, Math.max(0, v));
    const x = borner((evenement.clientX - cadre.left) / cadre.width);
    const y = borner((evenement.clientY - cadre.top) / cadre.height);
    const dernier = points.at(-1);
    if (dernier && Math.hypot(x - dernier[0], y - dernier[1]) < DISTANCE_MIN) return;
    points.push([x, y]);
  }

  function estTropPetit() {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const largeur = Math.max(...xs) - Math.min(...xs);
    const hauteur = Math.max(...ys) - Math.min(...ys);
    return points.length < 3 || Math.max(largeur, hauteur) < TAILLE_MIN;
  }

  // Désactive les gestes tactiles natifs : sans cela, Chrome peut ignorer
  // le premier appui sur un bouton après un tracé rapide.
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    // Un seul trait, un seul doigt, bouton principal de la souris.
    // Rien tant qu'un modèle est affiché.
    if (etat === 'termine' || modele || pointeur !== null || !e.isPrimary || e.button !== 0) return;
    pointeur = e.pointerId;
    canvas.setPointerCapture(pointeur); // suit le trait même hors du canvas
    points = [];
    ajouterPoint(e);
    changerEtat('en-cours');
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointeur) return;
    // Positions intermédiaires regroupées par le navigateur : trait plus fidèle.
    const groupe = e.getCoalescedEvents?.() ?? [];
    for (const position of groupe.length > 0 ? groupe : [e]) ajouterPoint(position);
    dessiner();
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointeur) return;
    pointeur = null;
    ajouterPoint(e);
    if (estTropPetit()) {
      points = [];
      changerEtat('trop-petit');
    } else {
      changerEtat('termine');
    }
  });

  // Geste interrompu par le système (appel, notification...) : on repart de zéro.
  canvas.addEventListener('pointercancel', (e) => {
    if (e.pointerId === pointeur) recommencer();
  });

  function recommencer() {
    interrompre();
    pointeur = null;
    points = [];
    modele = null;
    adverse = null;
    changerEtat('vide');
  }

  new ResizeObserver(ajusterTaille).observe(canvas);
  window.addEventListener('resize', ajusterTaille); // changement de densité d'écran
  ajusterTaille();

  return {
    recommencer,
    // Montre un contour seul et bloque le dessin, jusqu'à recommencer().
    montrer(contour) {
      points = [];
      modele = contour;
      avanceModele = 1;
      dessiner();
    },
    // Fait glisser le tracé de sa position d'origine vers sa position recadrée,
    // puis dessine le vrai contour. Coordonnées entre 0 et 1 ; depart et trace
    // ont le même nombre de points. En duel, le dessin de l'adversaire apparaît
    // à la fin. recommencer() efface tout.
    reveler(depart, trace, vraiContour, traceAdverse = null) {
      points = depart;
      adverse = traceAdverse;
      modele = vraiContour;
      avanceModele = 0;
      interrompre = animer(DUREE_RECADRAGE, (t) => {
        const p = adoucir(t);
        points = trace.map(([x, y], i) => [
          depart[i][0] + (x - depart[i][0]) * p,
          depart[i][1] + (y - depart[i][1]) * p,
        ]);
        dessiner();
        if (t < 1) return;
        interrompre = animer(DUREE_REVELATION, (avance) => {
          avanceModele = avance;
          dessiner();
        });
      });
    },
    // Copie du contour [[x, y], ...], sans répéter le premier point à la fin.
    lireContour: () => points.map((p) => [...p]),
  };
}
