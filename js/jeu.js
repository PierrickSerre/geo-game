// Point d'entrée : relie la zone de dessin et les départements à l'interface.
import { creerZoneDessin } from './dessin.js';
import { cadrer, chargerDepartements } from './geo.js';
import { comparer } from './score.js';

const etat = document.querySelector('#etat');
const boutonRecommencer = document.querySelector('#recommencer');
const boutonValider = document.querySelector('#valider');
const legende = document.querySelector('#legende');
const choix = document.querySelector('#departement');

const MESSAGES = {
  'vide': "Dessinez une forme d'un seul trait.",
  'en-cours': 'Relâchez pour fermer la forme.',
  'termine': 'Forme fermée.',
  'trop-petit': 'Tracé trop petit : dessinez plus grand.',
};

let departement = null; // département à dessiner

const zone = creerZoneDessin(document.querySelector('#dessin'), (nouvelEtat) => {
  etat.textContent = MESSAGES[nouvelEtat];
  boutonRecommencer.disabled = nouvelEtat !== 'termine';
  boutonValider.disabled = nouvelEtat !== 'termine' || !departement;
  legende.hidden = true;
});

boutonRecommencer.addEventListener('click', zone.recommencer);

boutonValider.addEventListener('click', () => {
  const resultat = comparer(zone.lireContour(), departement.contour);
  zone.superposer(...cadrer([resultat.trace, resultat.modele]));
  boutonValider.disabled = true;
  legende.hidden = false;
  etat.textContent = `${departement.nom} : ${resultat.score} / 100`;
});

// Provisoire : le département à dessiner est choisi dans la liste.
async function preparerChoix() {
  etat.textContent = 'Chargement des départements...';
  try {
    const departements = await chargerDepartements();
    choix.append(...departements.map(({ code, nom }) => new Option(`${code} - ${nom}`, code)));
    const choisir = () => {
      departement = departements.find(({ code }) => code === choix.value);
      zone.recommencer();
    };
    choix.addEventListener('change', choisir);
    choix.disabled = false;
    choisir();
  } catch (erreur) {
    console.error(erreur);
    etat.textContent = 'Impossible de charger les départements. Rechargez la page.';
  }
}

preparerChoix();
