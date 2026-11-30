export async function renderGames({ api, root }) {
  const result = await api('/games');
  const games = result.items || [];
  root.innerHTML = `
    <div class="heading"><div><div class="section-kicker">GAME LIBRARY · LOCAL RUNTIME</div><h1>Games</h1><p class="muted">Manage playable builds registered in this workspace.</p></div><span class="pill ok">${games.length} registered</span></div>
    <div class="games-grid" id="games-list"></div>
    <section class="panel"><h2>Runtime capabilities</h2>
      <div class="row"><span>Web Canvas runtime</span><span class="pill ok">Available</span></div>
      <div class="row"><span>Unreal Engine build pipeline</span><span class="pill warn">Not configured</span></div>
      <div class="row"><span>Native Android APK export</span><span class="pill warn">Not available</span></div>
    </section>`;
  const list = root.querySelector('#games-list');
  if (!games.length) { list.innerHTML = '<div class="empty">No games registered yet.</div>'; return; }
  for (const game of games) {
    const card = document.createElement('article');
    card.className = 'panel game-card';
    const title = document.createElement('h2'); title.textContent = game.name;
    const desc = document.createElement('p'); desc.className = 'muted'; desc.textContent = game.description;
    const meta = document.createElement('div'); meta.className = 'game-meta';
    for (const value of [game.runtime, 'v' + game.version, game.status]) {
      const pill = document.createElement('span'); pill.className = 'pill'; pill.textContent = value; meta.append(pill);
    }
    const actions = document.createElement('div'); actions.className = 'game-actions';
    const launch = document.createElement('button'); launch.className = 'primary'; launch.textContent = 'Play game';
    launch.addEventListener('click', () => window.open(game.entry, '_blank', 'noopener'));
    const details = document.createElement('small'); details.className = 'helper'; details.textContent = 'Targets: ' + game.targets.join(' · ');
    actions.append(launch, details); card.append(title, desc, meta, actions); list.append(card);
  }
}
