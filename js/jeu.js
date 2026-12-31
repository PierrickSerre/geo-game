// Point d'entrée : relie la zone de dessin et les départements à l'interface.
import { creerZoneDessin } from './dessin.js';
import { cadrer, chargerDepartements } from './geo.js';

const etat = document.querySelector('#etat');
const boutonRecommencer = document.querySelector('#recommencer');
const choix = document.querySelector('#departement');

const MESSAGES = {
  'vide': "Dessinez une forme d'un seul trait.",
  'en-cours': 'Relâchez pour fermer la forme.',
  'termine': 'Forme fermée.',
  'trop-petit': 'Tracé trop petit : dessinez plus grand.',
};

const zone = creerZoneDessin(document.querySelector('#dessin'), (nouvelEtat) => {
  etat.textContent = MESSAGES[nouvelEtat];
  boutonRecommencer.disabled = nouvelEtat !== 'termine';
});

boutonRecommencer.addEventListener('click', zone.recommencer);

// Provisoire : affiche le département choisi dans la liste.
async function preparerChoix() {
  etat.textContent = 'Chargement des départements...';
  try {
    const departements = await chargerDepartements();
    choix.append(...departements.map(({ code, nom }) => new Option(`${code} - ${nom}`, code)));
    const afficher = () => {
      const departement = departements.find(({ code }) => code === choix.value);
      zone.recommencer();
      zone.afficherModele(cadrer(departement.contour));
    };
    choix.addEventListener('change', afficher);
    choix.disabled = false;
    afficher();
  } catch (erreur) {
    console.error(erreur);
    etat.textContent = 'Impossible de charger les départements. Rechargez la page.';
  }
}

preparerChoix();
