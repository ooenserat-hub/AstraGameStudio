export async function renderDashboard({ api, root }) {
  root.innerHTML = `
    <div class="heading">
      <div><div class="section-kicker">Developer workspace · Live local status</div><h1>Studio Dashboard</h1>
      <p class="muted">Operational view of your projects, engine installations, task queue and system diagnostics.</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button id="dashboard-refresh" type="button">Refresh data</button><button id="dashboard-scan" class="primary" type="button">Run engine diagnostics</button></div>
    </div>
    <section class="panel" style="background:linear-gradient(118deg,#28265c 0%,#5148b8 58%,#7168ed 100%);color:#fff;border:0;padding:25px 28px">
      <div class="section-kicker" style="color:#d0ceff">ASTRA GAME STUDIO · LOCAL-FIRST</div>
      <h2 style="font-size:22px;color:#fff;margin-bottom:8px">Your development control room</h2>
      <p style="font-size:13px;line-height:1.7;color:#e1e0ff;margin:0">Monitor the systems that are actually connected. Actions below call the local platform API and record their results.</p>
      <p id="dashboard-updated" style="font-size:11px;color:#d0ceff;margin:12px 0 0">Loading workspace status…</p>
    </section>
    <p id="dashboard-message" class="muted" role="status" aria-live="polite"></p>
    <div id="dashboard-metrics" class="grid" style="margin-top:12px"></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr));margin-top:18px">
      <section class="panel" style="margin-top:0"><h2>Platform health</h2><div id="dashboard-health"></div></section>
      <section class="panel" style="margin-top:0"><h2>Execution queue</h2><div id="dashboard-queue"></div><button id="dashboard-open-tasks" type="button" style="margin-top:14px">Open task engine</button></section>
    </div>
    <section class="panel"><div class="heading"><div><h2>Project workspaces</h2><p class="muted">Latest registered projects on this computer.</p></div><button id="dashboard-open-projects" type="button">Manage projects</button></div><div id="dashboard-projects"></div></section>
    <section class="panel"><div class="heading"><div><h2>Recent diagnostics</h2><p class="muted">Most recent platform diagnostic records.</p></div><button id="dashboard-open-engines" type="button">Engine diagnostics</button></div><div id="dashboard-diagnostics"></div></section>
    <p class="helper" style="text-align:center;margin-top:22px">Engine detection does not install Unreal Engine. Unreal build, cook and package pipelines are not implemented yet.</p>`;
  const $ = selector => root.querySelector(selector);
  const message = $('#dashboard-message');
  const metricRoot = $('#dashboard-metrics');
  const healthRoot = $('#dashboard-health');
  const queueRoot = $('#dashboard-queue');
  const projectRoot = $('#dashboard-projects');
  const diagnosticRoot = $('#dashboard-diagnostics');
  function setMessage(text, error = false) { message.textContent = text; message.className = error ? 'muted error' : 'muted'; }
  function metric(label, value, note) {
    const card = document.createElement('article'); card.className = 'metric';
    const caption = document.createElement('span'); caption.textContent = label;
    const number = document.createElement('strong'); number.textContent = String(value);
    const detail = document.createElement('small'); detail.className = 'muted'; detail.textContent = note;
    card.append(caption, number, detail); metricRoot.append(card);
  }
  function row(target, label, value, tone = '') {
    const item = document.createElement('div'); item.className = 'row';
    const name = document.createElement('span'); name.textContent = label;
    const state = document.createElement('span'); state.className = 'pill ' + tone; state.textContent = value;
    item.append(name, state); target.append(item);
  }
  function empty(target, title, detail) {
    const el = document.createElement('div'); el.className = 'empty-state';
    const strong = document.createElement('strong'); strong.textContent = title;
    const hint = document.createElement('span'); hint.textContent = detail;
    el.append(strong, hint); target.replaceChildren(el);
  }
  async function refresh() {
    $('#dashboard-refresh').disabled = true;
    setMessage('Refreshing local platform data…');
    try {
      const [health, projects, engines, diagnostics, tasks, assets] = await Promise.all([
        api('/health'), api('/projects'), api('/engines/unreal'), api('/diagnostics'), api('/tasks'), api('/plugins')
      ]);
      const projectItems = projects.items || [], engineItems = engines.items || [];
      const diagnosticItems = diagnostics.items || [], taskItems = tasks.items || [];
      const completed = taskItems.filter(x => x.status === 'completed').length;
      const pending = taskItems.filter(x => x.status === 'pending').length;
      const failed = taskItems.filter(x => x.status === 'failed').length;
      metricRoot.replaceChildren();
      metric('PROJECTS', projectItems.length, 'Registered workspaces');
      metric('UNREAL INSTALLATIONS', engineItems.length, engineItems.filter(x => x.status === 'editor-found').length + ' editor executables found');
      metric('TASKS COMPLETED', completed, pending + ' pending · ' + failed + ' failed');
      metric('DIAGNOSTICS', diagnosticItems.length, 'Stored diagnostic records');
      metric('PLUGINS', (assets.items || []).length, 'Registered plugin configurations');
      healthRoot.replaceChildren();
      row(healthRoot, 'Local API', health.status === 'ok' ? 'Connected' : 'Unavailable', health.status === 'ok' ? 'ok' : 'bad');
      row(healthRoot, 'Database', health.database || 'Unknown', health.database === 'connected' ? 'ok' : 'bad');
      row(healthRoot, 'API version', 'v' + health.version);
      row(healthRoot, 'Audit fallback writes', health.audit?.fallbackWrites ?? 0, health.audit?.fallbackWrites ? 'warn' : 'ok');
      row(healthRoot, 'Audit write failures', health.audit?.fallbackWriteFailures ?? 0, health.audit?.fallbackWriteFailures ? 'bad' : 'ok');
      queueRoot.replaceChildren();
      row(queueRoot, 'Pending', pending, pending ? 'warn' : 'ok');
      row(queueRoot, 'Completed', completed, 'ok');
      row(queueRoot, 'Failed', failed, failed ? 'bad' : 'ok');
      projectRoot.replaceChildren();
      if (!projectItems.length) empty(projectRoot, 'No projects registered', 'Create a workspace to start using the project and asset systems.');
      else for (const project of projectItems.slice(0, 8)) {
        const item = document.createElement('div'); item.className = 'row';
        const info = document.createElement('div'); info.className = 'task-meta';
        const name = document.createElement('strong'); name.textContent = project.name;
        const location = document.createElement('small'); location.textContent = project.directory;
        info.append(name, location);
        const state = document.createElement('span'); state.className = 'pill ' + (project.status === 'active' ? 'ok' : ''); state.textContent = project.status;
        const check = document.createElement('button'); check.type = 'button'; check.textContent = 'Run integrity check';
        check.addEventListener('click', async () => {
          check.disabled = true; check.textContent = 'Checking…'; setMessage('Creating and executing project integrity check for ' + project.name + '…');
          try {
            const created = await api('/tasks', { method: 'POST', body: JSON.stringify({ projectId: project.id, title: 'Dashboard integrity check', taskType: 'project-integrity-check', input: {} }) });
            const result = await api('/tasks/' + encodeURIComponent(created.task.id) + '/execute', { method: 'POST' });
            setMessage(result.status === 'completed' ? project.name + ': project manifest and database record match.' : project.name + ': integrity check failed.');
            await refresh();
          } catch (error) { setMessage(error.message, true); }
          finally { check.disabled = false; check.textContent = 'Run integrity check'; }
        });
        item.append(info, state, check); projectRoot.append(item);
      }
      diagnosticRoot.replaceChildren();
      if (!diagnosticItems.length) empty(diagnosticRoot, 'No diagnostics recorded', 'Run engine diagnostics to create the first record.');
      else for (const diagnostic of diagnosticItems.slice(0, 8)) {
        const item = document.createElement('div'); item.className = 'row';
        const info = document.createElement('div'); info.className = 'task-meta';
        const title = document.createElement('strong'); title.textContent = diagnostic.message || diagnostic.code || 'Diagnostic';
        const detail = document.createElement('small'); detail.textContent = [diagnostic.component, diagnostic.code, diagnostic.created_at ? new Date(diagnostic.created_at).toLocaleString() : ''].filter(Boolean).join(' · ');
        info.append(title, detail);
        const severity = document.createElement('span'); severity.className = 'pill ' + (diagnostic.severity === 'error' ? 'bad' : diagnostic.severity === 'warning' ? 'warn' : 'ok'); severity.textContent = diagnostic.severity || 'info';
        item.append(info, severity); diagnosticRoot.append(item);
      }
      $('#dashboard-updated').textContent = 'Last updated: ' + new Date().toLocaleString() + ' · Local API v' + health.version;
      setMessage('Workspace data refreshed successfully.');
    } catch (error) { setMessage(error.message, true); }
    finally { $('#dashboard-refresh').disabled = false; }
  }
  $('#dashboard-refresh').addEventListener('click', refresh);
  $('#dashboard-scan').addEventListener('click', async event => {
    const button = event.currentTarget; button.disabled = true; button.textContent = 'Scanning…';
    try {
      const result = await api('/diagnostics/run', { method: 'POST', body: '{}' });
      setMessage(result.diagnostic.message + '. Diagnostic record saved.');
      await refresh();
    } catch (error) { setMessage(error.message, true); }
    finally { button.disabled = false; button.textContent = 'Run engine diagnostics'; }
  });
  $('#dashboard-open-tasks').addEventListener('click', () => document.querySelector('nav button[data-screen="tasks"]')?.click());
  $('#dashboard-open-projects').addEventListener('click', () => document.querySelector('nav button[data-screen="projects"]')?.click());
  $('#dashboard-open-engines').addEventListener('click', () => document.querySelector('nav button[data-screen="engines"]')?.click());
  await refresh();
}
