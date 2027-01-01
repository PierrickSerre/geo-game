# Geografix

A web geography game about the French departments: draw their outlines from memory, or find your way
from one to another. The game itself is in French.

**Play: https://pierrickserre.github.io/geografix/**

## Modes

- **Drawing**: draw random departments of mainland France and Corsica, each in a single stroke, with
  a mouse or a finger. The shape closes by itself. Only the shape is scored, out of 100: size and
  position do not matter, but orientation does, so keep north up.
  Settings: outline shown for 3 seconds before drawing, number of departments, time limit.
- **Daily challenge**: the same 5 departments for everyone, one try per day. It resumes where you
  left it.
- **Duel**: play 5 drawings, 3 routes or 3 mysteries, then send a link to a friend, who plays the same
  ones and sees what you did after each round. The best drawings win, or the fewest extra departments
  (route) or guesses (mystery). The settings chosen apply to both players.
- **Route**: name the departments to cross to link two of them. One route a day for everyone, longer and
  longer from Monday to Sunday. In free play, each completed route leads to a longer one, and the tries
  you save carry over. Settings: distance, hidden borders, spare
  tries, time limit.
- **Mystery**: find the hidden department. Each guess gives its distance and the direction to follow. One
  mystery a day for everyone, and as many random ones as you like. Settings: hidden borders, no
  direction, number of tries.

Records only count with the base settings (`js/settings.js`), so that they stay comparable. Drawing has
one record with the preview and one without.

## Run locally

The project is plain HTML, CSS and JavaScript, with no dependency and no build step. It only needs a
local server, because ES modules do not load over `file://`:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. The Live Server extension for VS Code works too.

Tests (Node 22 or later), also run by GitHub Actions on each pull request:

```bash
node --test tests/*.test.js
```

## Deploy

GitHub Pages publishes the `main` branch. Before each release, increase the version number in
`index.html`, so that browsers do not keep old files in cache:

```bash
perl -pi -e 's/\?v=(\d+)/"?v=".($1+1)/ge' index.html
```

## Installed game and offline play

The game can be installed from the browser, and works offline after the first visit. `sw.js` reads the
files to keep in `index.html`, so there is no list to maintain: the version number above is enough. It
only runs over `https`, so that a local server always shows the files being edited.

`icons/` holds `icon.svg` as PNG files, for the systems that need them.

## Code layout

| File | Role |
|---|---|
| `js/game.js` | Entry point: flow of a drawing game, links between pages and games |
| `js/navigation.js` | Addresses of the pages and games, back button |
| `js/pages.js` | Home and page of each mode |
| `js/profile-page.js` | Profile page: level, map of the best scores, badges, records |
| `js/profile.js` | Experience, levels and badges |
| `js/reward.js` | Badge and level notifications, experience given by a game |
| `js/tutorial.js` | How to play: animated demo of each mode |
| `js/settings.js` | Settings of the modes and duels, kept in the browser |
| `js/settings-form.js` | Rows of settings, on the pages and in the preferences |
| `js/preferences.js` | Preferences window: sound, vibrations, animations |
| `js/sound.js` | Sounds, made by the browser without any file |
| `js/confetti.js` | Celebration of a record or a victory |
| `js/clock.js` | Time limit |
| `js/dialog.js` | Confirmation window, closing of the other ones |
| `js/art.js` | Overlaid outlines: round summaries and illustrations |
| `js/drawing.js` | Drawing area |
| `js/geo.js` | Loading and projection of the outlines |
| `js/map.js` | Raised maps of France |
| `js/daily.js` | Daily challenge and daily route: picks based on the date, text to share |
| `js/duel.js` | Duel: everything is encoded in the link, without a server |
| `js/route.js` | Route mode: neighbors, paths, tries and search by name |
| `js/route-screen.js` | Route mode screen |
| `js/mystery.js` | Mystery mode: distances, directions and tries |
| `js/mystery-screen.js` | Mystery mode screen |
| `js/rival.js` | Duel on the map: departments named by the opponent |
| `js/department-field.js` | Input of a department, with suggestions |
| `js/share.js` | Share menu or copy |
| `js/progress.js` | Records, best scores, daily challenge progress and profile |
| `js/animation.js` | Animations |
| `js/score.js` | Scoring |
| `js/install.js` | Invitation to install the game, start of the service worker |
| `sw.js` | Service worker: keeps the files to play offline |
| `manifest.webmanifest` | Name and icons of the installed game |
| `data/departments.geojson` | Outlines of the departments |

## Scoring

Both outlines are resampled to 200 evenly spaced points, centered, then brought to the same scale. The
gap is the mean distance from one outline to the other, measured both ways. The scale is set with
`PERFECT_GAP` and `ZERO_GAP`, at the top of `js/score.js`.

For departments made of several pieces, only the largest one is kept: islands and enclaves are
ignored.

## Progress

Settings, records and the best score of each department are kept in the browser (`localStorage`). Nothing is sent
online.

## Data

Outlines: IGN, Admin Express, 2018 edition, simplified by the
[france-geojson](https://github.com/gregoiredavid/france-geojson) project and released under the
[Licence Ouverte](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) (French open license).

Font: [Rubik](https://github.com/googlefonts/rubik), under the SIL Open Font License (text in
`fonts/`).
