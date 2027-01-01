// End of a duel round in the map modes: the departments named by the opponent, in their color on the
// map and listed under it.

// rival: { nickname, codes }, or null to hide the list.
export function showRival(map, list, names, rival) {
  list.hidden = !rival;
  if (!rival) return;
  const label = document.createElement('li');
  label.className = 'rival-name';
  label.textContent = rival.nickname;
  list.replaceChildren(label, ...rival.codes.map((code) => {
    const element = document.createElement('li');
    element.textContent = names.get(code);
    element.dataset.state = 'rival';
    return element;
  }));
  // The player's own departments keep their color.
  for (const code of rival.codes) if (!map.isMarked(code)) map.mark(code, 'rival');
}
