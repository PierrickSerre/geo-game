// Profile of the player: experience, level and badges. Rules only, no access to the page. Everything
// is kept with the progress, in the browser.

// Experience given by each event.
export const XP = {
  drawing: (score) => Math.round(score / 5),
  dailyCompleted: 50,
  route: (perfect) => (perfect ? 15 : 10),
  mystery: (triesLeft) => 10 + 2 * triesLeft,
  dailyMystery: 20,
  dailyRoute: 20,
  duel: 30,
  victory: 20,
};

// From the given level on.
const TITLES = [
  [30, 'Légende'], [20, 'Géomètre'], [15, 'Cartographe'], [11, 'Géographe'], [8, 'Pilote'],
  [5, 'Guide'], [3, 'Nomade'], [1, 'Touriste'],
];

// Each level takes a little longer than the previous one: 100, 150, 200...
const xpToReach = (level) => 25 * (level - 1) * (level + 2);

// gained and needed: within the level.
export function levelOf(xp) {
  let level = 1;
  while (xpToReach(level + 1) <= xp) level += 1;
  return {
    level,
    title: TITLES.find(([minimum]) => level >= minimum)[1],
    gained: xp - xpToReach(level),
    needed: xpToReach(level + 1) - xpToReach(level),
  };
}

// Best score of each department drawn, with or without preview.
function bestScores({ classic, easy }) {
  const best = { ...classic.scores };
  for (const [code, score] of Object.entries(easy.scores)) best[code] = Math.max(score, best[code] ?? 0);
  return best;
}

const drawn = (data, codes) => codes.filter((code) => bestScores(data)[code] !== undefined).length;
const region = (codes) => ({ region: codes, goal: codes.length, count: (data) => drawn(data, codes) });
const drawings = (data, minimum) => Object.values(bestScores(data)).filter((score) => score >= minimum).length;

// Earned when count(data), from the progress, reaches the goal. region: departments shown on the badge,
// instead of an icon.
export const BADGES = [
  { id: 'first', name: 'Premier trait', text: 'Dessiner un département', goal: 1, count: (data) => drawings(data, 0) },
  { id: 'brittany', name: 'Bretagne', text: 'Dessiner ses 4 départements', ...region(['22', '29', '35', '56']) },
  { id: 'corsica', name: 'Île de Beauté', text: 'Dessiner les 2 départements corses', ...region(['2A', '2B']) },
  { id: 'paris', name: 'Île-de-France', text: 'Dessiner ses 8 départements', ...region(['75', '77', '78', '91', '92', '93', '94', '95']) },
  { id: 'half', name: 'Mi-parcours', text: 'Dessiner 48 départements', goal: 48, count: (data) => drawings(data, 0) },
  { id: 'france', name: 'Tour de France', text: 'Dessiner les 96 départements', goal: 96, region: 'all', count: (data) => drawings(data, 0) },
  { id: 'precise', name: 'Main sûre', text: 'Obtenir 90 sur un dessin', goal: 1, count: (data) => drawings(data, 90) },
  { id: 'green', name: 'Tout en vert', text: '20 départements à 75 ou plus', goal: 20, count: (data) => drawings(data, 75) },
  { id: 'record', name: 'Belle copie', text: '400 points en une partie, sans aperçu', goal: 400, count: (data) => data.classic.record ?? 0 },
  { id: 'routes', name: 'Bon voyage', text: "5 trajets d'affilée", goal: 5, count: (data) => data.routes },
  { id: 'straight', name: 'Ligne droite', text: '10 trajets parfaits', goal: 10, count: (data) => data.profile.perfectRoutes },
  { id: 'mysteries', name: 'Fin limier', text: "5 mystères d'affilée", goal: 5, count: (data) => data.mystery.record },
  { id: 'flair', name: 'Flair', text: '5 mystères en 3 essais ou moins', goal: 5, count: (data) => data.profile.quickMysteries },
  { id: 'week', name: 'Une semaine', text: 'Défi du jour, 7 jours de suite', goal: 7, count: (data) => data.profile.bestStreak },
  { id: 'duel', name: 'En garde', text: 'Terminer un duel', goal: 1, count: (data) => data.profile.duels },
  { id: 'victories', name: 'Sur le podium', text: 'Gagner 3 duels', goal: 3, count: (data) => data.profile.victories },
];

const earnedIds = (data) => BADGES.filter(({ goal, count }) => count(data) >= goal).map(({ id }) => id);

// Profile of someone who played before profiles existed: their best results count.
function startFrom(data) {
  const scores = [data.classic, data.easy].flatMap(({ scores: list }) => Object.values(list));
  const xp = scores.reduce((sum, score) => sum + XP.drawing(score), 0)
    + data.routes * XP.route(false) + data.mystery.record * XP.mystery(0);
  const profile = {
    xp, perfectRoutes: 0, quickMysteries: 0, duels: 0, victories: 0, bestStreak: data.daily.streak, badges: [], avatar: null,
  };
  return { ...profile, badges: earnedIds({ ...data, profile }) };
}

// onReward({ badge }) or onReward({ level, title }): something was just earned. onChange(): experience
// or badges have changed.
export function createProfile({ progress, onReward = () => {}, onChange = () => {} }) {
  let xpBefore = 0; // at the start of the game

  function read() {
    const data = progress.read();
    if (!data.profile) progress.saveProfile(startFrom(data));
    return progress.read();
  }

  return {
    read,
    // Starts counting what a game gives.
    begin() {
      xpBefore = read().profile.xp;
    },
    // Since begin(): { from, to }, in experience.
    earned: () => ({ from: xpBefore, to: read().profile.xp }),
    // Call it after saving the result of a round or a game. counts: what to add to the counters, such
    // as { duels: 1 }.
    add(xp, counts = {}) {
      const data = read();
      const { profile } = data;
      const before = levelOf(profile.xp).level;
      profile.xp += xp;
      for (const [name, value] of Object.entries(counts)) profile[name] += value;
      profile.bestStreak = Math.max(profile.bestStreak, data.daily.streak);
      const added = earnedIds(data).filter((id) => !profile.badges.includes(id));
      profile.badges.push(...added);
      progress.saveProfile(profile);
      const { level, title } = levelOf(profile.xp);
      if (level > before) onReward({ level, title });
      for (const id of added) onReward({ badge: BADGES.find((badge) => badge.id === id) });
      onChange();
    },
    setAvatar(code) {
      progress.saveProfile({ ...read().profile, avatar: code });
    },
  };
}
