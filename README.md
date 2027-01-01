# Geografix

Un jeu web de géographie : dessinez de mémoire le contour des départements
français, le jeu note la précision de votre tracé.

**Jouer : https://pierrickserre.github.io/geografix/**

## Règles

- Une partie compte 5 départements de métropole, tirés au hasard.
- Chaque contour se dessine d'un seul trait, à la souris ou au doigt. La forme
  se referme toute seule.
- Seule la forme est notée, sur 100. La taille et la position ne comptent pas,
  mais l'orientation compte : gardez le nord en haut.
- Le défi du jour propose les mêmes 5 départements à tout le monde, avec un seul
  essai par jour. Il se reprend là où on l'a laissé.
- En duel, vous dessinez 5 départements puis envoyez un lien à un ami, qui joue les
  mêmes et voit vos dessins après chaque manche. Le meilleur total gagne.
- En mode trajet, nommez les départements à traverser pour en relier deux. Chaque
  trajet réussi en lance un plus long, et les essais économisés servent pour la suite.
- En mode facile, la silhouette s'affiche 3 secondes avant de dessiner.

## Lancer en local

Le projet est en HTML, CSS et JavaScript, sans dépendance ni compilation. Il
faut seulement un serveur local, car les modules ES ne se chargent pas en
`file://` :

```bash
python3 -m http.server 8000
```

Ouvrez ensuite http://localhost:8000. L'extension Live Server de VS Code
convient aussi.

Tests (Node 22 ou plus récent) :

```bash
node --test tests/
```

## Mettre en ligne

GitHub Pages publie la branche `main`. Avant chaque mise en ligne, augmentez le
numéro de version dans `index.html`, pour que les navigateurs ne gardent pas
d'anciens fichiers en cache :

```bash
perl -pi -e 's/\?v=(\d+)/"?v=".($1+1)/ge' index.html
```

## Organisation du code

| Fichier | Rôle |
|---|---|
| `js/jeu.js` | Déroulé de la partie et interface |
| `js/dessin.js` | Zone de dessin |
| `js/geo.js` | Chargement et projection des contours |
| `js/carte.js` | Carte de France en relief |
| `js/defi.js` | Défi du jour : tirage selon la date, texte à partager |
| `js/duel.js` | Duel : tout est encodé dans le lien, sans serveur |
| `js/trajet.js` | Mode trajet : voisins, chemins, essais et recherche par nom |
| `js/ecran-trajet.js` | Écran du mode trajet |
| `js/partage.js` | Menu de partage ou copie |
| `js/progression.js` | Records, meilleurs scores et avancement du défi |
| `js/animation.js` | Animations |
| `js/score.js` | Calcul du score |
| `data/departements.geojson` | Contours des départements |

## Calcul du score

Les deux contours sont ramenés à 200 points équidistants, centrés, puis mis à la
même échelle. L'écart est la distance moyenne d'un contour à l'autre, mesurée
dans les deux sens. Le barème se règle avec `ECART_PARFAIT` et `ECART_NUL`, en
haut de `js/score.js`.

Pour les départements en plusieurs morceaux, seul le plus grand est gardé : les
îles et les enclaves sont ignorées.

## Progression

Le record de chaque mode et le meilleur score de chaque département sont gardés
dans le navigateur (`localStorage`). Rien n'est envoyé en ligne.

## Données

Contours : IGN, Admin Express, édition 2018, simplifiés par le projet
[france-geojson](https://github.com/gregoiredavid/france-geojson) et diffusés
sous [Licence Ouverte](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).

Police : [Rubik](https://github.com/googlefonts/rubik), sous licence SIL Open Font
License (texte dans `polices/`).
