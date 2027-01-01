# Geografix

A web geography game about the French departments: draw their outlines from memory, or find your way
from one to another. The game itself is in French.

**Play: https://pierrickserre.github.io/geografix/**

## Modes

- **Classic**: draw 5 random departments of mainland France and Corsica, each in a single stroke, with
  a mouse or a finger. The shape closes by itself. Only the shape is scored, out of 100: size and
  position do not matter, but orientation does, so keep north up.
- **Easy**: the same, with the outline shown for 3 seconds before drawing.
- **Daily challenge**: the same 5 departments for everyone, one try per day. It resumes where you
  left it.
- **Duel**: draw 5 departments, then send a link to a friend, who plays the same ones and sees your
  drawings after each round. The best total wins.
- **Route**: name the departments to cross to link two of them. Each completed route leads to a longer
  one, and the tries you save carry over.

## Run locally

The project is plain HTML, CSS and JavaScript, with no dependency and no build step. It only needs a
local server, because ES modules do not load over `file://`:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. The Live Server extension for VS Code works too.

Tests (Node 22 or later):

```bash
node --test tests/*.test.js
```

## Deploy

GitHub Pages publishes the `main` branch. Before each release, increase the version number in
`index.html`, so that browsers do not keep old files in cache:

```bash
perl -pi -e 's/\?v=(\d+)/"?v=".($1+1)/ge' index.html
```

## Code layout

| File | Role |
|---|---|
| `js/game.js` | Entry point: flow of a game and interface |
| `js/drawing.js` | Drawing area |
| `js/geo.js` | Loading and projection of the outlines |
| `js/map.js` | Raised maps of France |
| `js/daily.js` | Daily challenge: picks based on the date, text to share |
| `js/duel.js` | Duel: everything is encoded in the link, without a server |
| `js/route.js` | Route mode: neighbors, paths, tries and search by name |
| `js/route-screen.js` | Route mode screen |
| `js/share.js` | Share menu or copy |
| `js/progress.js` | Records, best scores and daily challenge progress |
| `js/animation.js` | Animations |
| `js/score.js` | Scoring |
| `data/departments.geojson` | Outlines of the departments |

## Scoring

Both outlines are resampled to 200 evenly spaced points, centered, then brought to the same scale. The
gap is the mean distance from one outline to the other, measured both ways. The scale is set with
`PERFECT_GAP` and `ZERO_GAP`, at the top of `js/score.js`.

For departments made of several pieces, only the largest one is kept: islands and enclaves are
ignored.

## Progress

Records and the best score of each department are kept in the browser (`localStorage`). Nothing is sent
online.

## Data

Outlines: IGN, Admin Express, 2018 edition, simplified by the
[france-geojson](https://github.com/gregoiredavid/france-geojson) project and released under the
[Licence Ouverte](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) (French open license).

Font: [Rubik](https://github.com/googlefonts/rubik), under the SIL Open Font License (text in
`fonts/`).
