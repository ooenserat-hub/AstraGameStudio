export async function renderEngines({ api, root }) {
  const [data, projectData] = await Promise.all([
    api('/engines/unreal'),
    api('/projects'),
  ]);
  const items = data.items || [];
  const projects = projectData.items || [];
  root.innerHTML = `
    <div class="heading"><div><div class="section-kicker">Engine environment</div><h1>Engine Diagnostics</h1><p class="muted">Inspect Unreal Engine installations and explicitly open a project in the selected editor.</p></div><button id="run-diagnostics" class="primary">Scan again</button></div>
    <div class="grid">
      <article class="metric"><span>Detected installations</span><strong>${items.length}</strong></article>
      <article class="metric"><span>Editor executable found</span><strong>${items.filter(x=>x.status==='editor-found').length}</strong></article>
      <article class="metric"><span>Installation action</span><strong style="font-size:19px">Read only</strong></article>
    </div>
    <section class="panel"><h2>Installed engine versions</h2>
      <label class="field">Project to launch
        <select id="launch-project"><option value="">Choose a project</option>${projects.map(project => `<option value="${project.id}">${project.name}</option>`).join('')}</select>
      </label>
      <div id="engine-list"></div>
    </section>
    <section class="panel"><h2>Latest scan report</h2><div id="diagnostic-result" class="run-result">Run a scan to create a fresh diagnostic record.</div></section>`;
  const list = root.querySelector('#engine-list');
  const output = root.querySelector('#diagnostic-result');
  if (!items.length) list.innerHTML = '<div class="empty-state"><strong>No Unreal installation detected</strong><span>No installation was attempted. The engine can be connected later when available.</span></div>';
  else for (const engine of items) {
    const row = document.createElement('div'); row.className='row';
    const info = document.createElement('div'); info.className='task-meta';
    const name = document.createElement('strong'); name.textContent='Unreal Engine '+engine.version;
    const path = document.createElement('small'); path.textContent=engine.installPath;
    info.append(name,path);
    const status = document.createElement('span'); status.className='pill '+(engine.status==='editor-found'?'ok':'warn'); status.textContent=engine.status;
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'primary';
    action.textContent = 'Open in Editor';
    action.disabled = engine.status !== 'editor-found' || !projects.length;
    action.addEventListener('click', async () => {
      const projectId = root.querySelector('#launch-project').value;
      if (!projectId) {
        output.textContent = 'Choose a project before launching Unreal Editor.';
        output.className = 'run-result failure';
        return;
      }
      action.disabled = true;
      action.textContent = 'Opening…';
      try {
        const result = await api('/engines/unreal/launch', { method: 'POST', body: JSON.stringify({
          projectId,
          installPath: engine.installPath,
        }) });
        output.textContent = `Unreal Editor launch requested for ${result.launched.projectPath}.`;
        output.className = 'run-result success';
      } catch (error) {
        output.textContent = error.message;
        output.className = 'run-result failure';
      } finally {
        action.disabled = engine.status !== 'editor-found';
        action.textContent = 'Open in Editor';
      }
    });
    row.append(info,status,action); list.append(row);
  }
  root.querySelector('#run-diagnostics').addEventListener('click', async event => {
    const button=event.currentTarget; button.disabled=true; button.textContent='Scanning…';
    try { const result=await api('/diagnostics/run',{method:'POST',body:'{}'}); output.textContent=result.diagnostic.message; output.className='run-result '+(result.installations.length?'success':''); }
    catch(error){output.textContent=error.message;output.className='run-result failure';}
    finally {button.disabled=false;button.textContent='Scan again';}
  });
}
