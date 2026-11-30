export async function renderProjects({ api, root }) {
  const data = await api('/projects');
  const items = data.items || [];
  root.innerHTML = `
    <div class="heading"><div><div class="section-kicker">Workspace management</div><h1>Projects</h1><p class="muted">Your local game workspaces, organized and ready for production.</p></div><span class="pill">${items.length} registered</span></div>
    <section class="panel"><div class="section-kicker">New workspace</div><h2>Create project</h2><form id="create-project" class="task-form">
      <label class="field">Project name<input name="name" required maxlength="64" placeholder="My First Game"></label>
      <label class="field">Unreal version <input name="engineVersion" placeholder="5.x · optional"></label>
      <button class="primary" type="submit">Create workspace</button>
    </form><p id="form-message" class="muted" role="status" aria-live="polite"></p></section>
    <section class="panel"><div class="heading"><div><h2>Project library</h2><p class="muted">Workspaces registered on this computer.</p></div></div><div id="project-list"></div></section>`;
  const list = root.querySelector('#project-list');
  if (!items.length) {
    list.innerHTML = '<div class="empty-state"><strong>Your workspace starts here</strong><span>Create your first project to organize scenes, assets and tasks.</span></div>';
  } else for (const project of items) {
    const card = document.createElement('div'); card.className = 'row';
    const info = document.createElement('div'); info.className = 'task-meta';
    const title = document.createElement('strong'); title.textContent = project.name;
    const location = document.createElement('small'); location.textContent = project.directory;
    info.append(title, location);
    const status = document.createElement('span'); status.className = 'pill ' + (project.status === 'active' ? 'ok' : ''); status.textContent = project.status;
    card.append(info, status); list.append(card);
  }
  root.querySelector('#create-project').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const message = root.querySelector('#form-message');
    const button = event.currentTarget.querySelector('button');
    button.disabled = true; button.textContent = 'Creating…';
    try {
      await api('/projects', { method: 'POST', body: JSON.stringify({ name: form.get('name'), engineVersion: form.get('engineVersion') || null }) });
      await renderProjects({ api, root });
      root.querySelector('#form-message').textContent = 'Workspace created and registered successfully.';
    } catch (error) { message.textContent = error.message; message.className = 'muted error'; }
    finally { if (button.isConnected) { button.disabled = false; button.textContent = 'Create workspace'; } }
  });
}
