export async function renderTasks({ api, root }) {
  root.innerHTML = `
    <div class="heading"><div><div class="section-kicker">Execution workspace</div><h1>Task Engine</h1><p class="muted">Create a verified project check, run it explicitly, and inspect the execution record.</p></div><span class="pill">Local execution</span></div>
    <section class="panel">
      <h2>Create task</h2>
      <form id="task-form" class="task-form">
        <label class="field">Project<select name="projectId" required><option value="">Choose a project</option></select></label>
        <label class="field">Task type<select name="taskType"><option value="project-integrity-check">Project integrity check</option></select></label>
        <button class="primary" type="submit">Create task</button>
      </form>
      <p class="helper">This handler verifies the selected project's manifest against its database record. Other task types are not exposed until their handlers exist.</p>
      <p id="task-message" class="muted" role="status" aria-live="polite"></p>
    </section>
    <section class="panel"><div class="heading"><div><h2>Task queue</h2><p class="muted">Pending tasks can be started manually. Each task can run once.</p></div><button id="refresh-tasks" type="button">Refresh</button></div><div id="task-list"><div class="empty">Loading tasks…</div></div></section>
  `;

  const projectSelect = root.querySelector('[name="projectId"]');
  const projectResponse = await api('/projects');
  const projects = projectResponse.items || [];
  for (const project of projects) {
    const option = document.createElement('option');
    option.value = project.id;
    option.textContent = project.name;
    projectSelect.append(option);
  }

  const list = root.querySelector('#task-list');
  const message = root.querySelector('#task-message');
  const form = root.querySelector('#task-form');

  function pill(status) {
    const el = document.createElement('span');
    el.className = 'pill ' + (status === 'completed' ? 'ok' : status === 'failed' ? 'bad' : status === 'pending' ? 'warn' : '');
    el.textContent = status;
    return el;
  }

  async function showRuns(taskId, target) {
    const response = await api('/agent-runs?taskId=' + encodeURIComponent(taskId));
    const runs = response.items || [];
    if (!runs.length) return;
    const details = document.createElement('div');
    details.className = 'run-result';
    for (const run of runs) {
      const line = document.createElement('div');
      let output = null;
      try { output = run.output_json ? JSON.parse(run.output_json) : null; } catch {}
      const summary = output?.valid === true
        ? 'Manifest verified · ' + (output.checkedAt || 'completed')
        : output?.message || (output ? JSON.stringify(output) : 'No output recorded');
      line.textContent = 'Execution ' + run.status + ' — ' + summary;
      details.append(line);
    }
    target.append(details);
  }

  async function refresh() {
    list.replaceChildren();
    const query = projectSelect.value ? '?projectId=' + encodeURIComponent(projectSelect.value) : '';
    const response = await api('/tasks' + query);
    const items = response.items || [];
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const strong = document.createElement('strong');
      strong.textContent = 'No tasks yet';
      const hint = document.createElement('span');
      hint.textContent = projects.length ? 'Create a project integrity check to begin.' : 'Create a project before adding an executable task.';
      empty.append(strong, hint);
      list.append(empty);
      return;
    }
    for (const task of items) {
      const row = document.createElement('article');
      row.className = 'task-item';
      const meta = document.createElement('div');
      meta.className = 'task-meta';
      const title = document.createElement('strong');
      title.textContent = task.title;
      const sub = document.createElement('small');
      sub.textContent = task.task_type + ' · ' + new Date(task.created_at).toLocaleString();
      meta.append(title, sub);
      const status = pill(task.status);
      row.append(meta, status);
      if (task.task_type === 'project-integrity-check' && task.status === 'pending') {
        const runButton = document.createElement('button');
        runButton.type = 'button';
        runButton.className = 'primary run-button';
        runButton.textContent = 'Run check';
        runButton.addEventListener('click', async () => {
          runButton.disabled = true;
          runButton.textContent = 'Running…';
          try {
            const result = await api('/tasks/' + encodeURIComponent(task.id) + '/execute', { method: 'POST' });
            message.textContent = result.status === 'completed' ? 'Project integrity check completed.' : 'Execution finished with a failure.';
            message.className = result.status === 'completed' ? 'muted' : 'muted error';
            await refresh();
          } catch (error) {
            message.textContent = error.message;
            message.className = 'muted error';
            await refresh().catch(() => {});
          }
        });
        row.append(runButton);
      }
      list.append(row);
      await showRuns(task.id, row);
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!projectSelect.value) {
      message.textContent = 'Select a project first. This check requires a project manifest.';
      message.className = 'muted error';
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await api('/tasks', { method: 'POST', body: JSON.stringify({
        projectId: projectSelect.value,
        title: 'Project integrity check',
        taskType: 'project-integrity-check',
        input: {}
      }) });
      message.textContent = 'Task created. Run it when you are ready.';
      message.className = 'muted';
      await refresh();
    } catch (error) {
      message.textContent = error.message;
      message.className = 'muted error';
    } finally {
      submit.disabled = false;
    }
  });

  root.querySelector('#refresh-tasks').addEventListener('click', () => refresh().catch(error => {
    message.textContent = error.message;
    message.className = 'muted error';
  }));
  projectSelect.addEventListener('change', () => refresh().catch(error => {
    message.textContent = error.message;
    message.className = 'muted error';
  }));

  if (!projects.length) {
    projectSelect.disabled = true;
    form.querySelector('button').disabled = true;
    message.textContent = 'No projects found. Create a project before running integrity checks.';
  }
  await refresh();
}
