// Point d'entrée : relie la zone de dessin à l'interface.
import { creerZoneDessin } from './dessin.js';

const etat = document.querySelector('#etat');
const boutonRecommencer = document.querySelector('#recommencer');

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
etat.textContent = MESSAGES.vide;
