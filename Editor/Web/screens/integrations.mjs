export async function renderIntegrations({ api, root }) {
  const data = await api('/integrations');
  const items = data.items || [];
  root.innerHTML = `
    <div class="heading"><div><div class="section-kicker">Local-first toolchain</div><h1>Open Source Integrations</h1><p class="muted">Inspect the six approved tools, their licenses, and their actual local runtime availability. Detection does not install or launch software.</p></div><button id="refresh-integrations" class="primary">Refresh status</button></div>
    <div class="grid">
      <article class="metric"><span>Registered tools</span><strong>${data.summary?.total ?? items.length}</strong></article>
      <article class="metric"><span>Ready locally</span><strong>${data.summary?.ready ?? 0}</strong></article>
      <article class="metric"><span>Not installed</span><strong>${data.summary?.notInstalled ?? 0}</strong></article>
    </div>
    <div id="integration-list" class="games-grid" style="margin-top:18px"></div>
    <section class="panel"><h2>Integration policy</h2><p class="muted">Astra remains the system of record. Unreal Engine remains the primary engine direction; Godot is an optional independent engine. Blender, Krita and Material Maker are external content tools. Tracy requires application instrumentation. Playwright is a locally vendored test runtime and still requires a compatible browser.</p><p class="helper">No application is downloaded, installed, or started by this status screen. A ready status means only that the expected runtime was found.</p></section>`;
  const list = root.querySelector('#integration-list');
  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'panel game-card';
    const top = document.createElement('div');
    top.className = 'game-meta';
    const status = document.createElement('span');
    status.className = 'pill ' + (item.status === 'ready' ? 'ok' : 'warn');
    status.textContent = item.status === 'ready' ? 'Ready' : 'Not Installed';
    const license = document.createElement('span');
    license.className = 'pill';
    license.textContent = item.license;
    top.append(status, license);
    const heading = document.createElement('h2');
    heading.textContent = item.name;
    const category = document.createElement('p');
    category.className = 'muted';
    category.textContent = item.category;
    const detail = document.createElement('p');
    detail.className = 'helper';
    detail.textContent = item.status === 'ready'
      ? `Runtime found${item.version ? ` · ${item.version}` : ''}${item.browserAvailable === false ? ' · browser not detected' : ''}. ${item.notes}`
      : `No local runtime detected. ${item.notes}`;
    const capabilities = document.createElement('p');
    capabilities.className = 'helper';
    capabilities.textContent = 'Capabilities: ' + (item.supports || []).join(', ');
    const provenance = item.provenance;
    const provenanceDetail = document.createElement('p');
    provenanceDetail.className = 'helper';
    if (provenance) {
      const pinState = provenance.sourcePinned ? 'Source pinned' : 'Source revision not pinned';
      const tag = provenance.sourceTag ? ' · tag ' + provenance.sourceTag : '';
      const commit = provenance.sourceCommit ? ' · ' + provenance.sourceCommit.slice(0, 12) : '';
      const sourceVersion = provenance.sourceVersion && provenance.sourceVersion !== provenance.version ? ' · source tree ' + provenance.sourceVersion : '';
      const packaging = provenance.vendored ? 'Vendored component' : 'Optional external tool';
      const hostNote = provenance.hostCompatibilityNotes ? ' · Host constraint: ' + provenance.hostCompatibilityNotes : '';
      provenanceDetail.textContent = packaging + ' · ' + pinState + tag + sourceVersion + commit + '. License review: ' + provenance.licenseAuditStatus + hostNote;
    } else {
      provenanceDetail.textContent = 'Source provenance not recorded.';
    }
    const link = document.createElement('a');
    link.href = item.repository;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Official source repository';
    card.append(top, heading, category, detail, capabilities, provenanceDetail, link);
    if (item.id === 'tracy') {
      const controls = document.createElement('section');
      controls.className = 'panel';
      const controlsTitle = document.createElement('h3');
      controlsTitle.textContent = 'Native C/C++ profiling';
      const projectSelect = document.createElement('select');
      projectSelect.setAttribute('aria-label', 'Project for Tracy inspection');
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = 'Select a project';
      projectSelect.append(placeholder);
      const result = document.createElement('p');
      result.className = 'helper';
      result.textContent = 'Inspect a native project or generate a separate Tracy integration overlay. Existing source files will not be modified.';
      const buttons = document.createElement('div');
      buttons.className = 'actions';
      const inspectButton = document.createElement('button');
      inspectButton.type = 'button';
      inspectButton.className = 'secondary';
      inspectButton.textContent = 'Inspect project';
      const generateButton = document.createElement('button');
      generateButton.type = 'button';
      generateButton.className = 'primary';
      generateButton.textContent = 'Generate C++ overlay';
      buttons.append(inspectButton, generateButton);
      controls.append(controlsTitle, projectSelect, buttons, result);
      card.append(controls);
      try {
        const projects = await api('/projects');
        for (const project of projects.items || []) {
          const option = document.createElement('option');
          option.value = project.id;
          option.textContent = project.name;
          projectSelect.append(option);
        }
        if (!projectSelect.options.length || projectSelect.options.length === 1) {
          result.textContent = 'Create a project first, then select it here.';
        }
      } catch (error) {
        result.textContent = 'Could not load projects: ' + error.message;
      }
      const setBusy = busy => {
        inspectButton.disabled = busy || !projectSelect.value;
        generateButton.disabled = busy || !projectSelect.value;
      };
      projectSelect.addEventListener('change', () => setBusy(false));
      setBusy(false);
      inspectButton.addEventListener('click', async () => {
        if (!projectSelect.value) return;
        setBusy(true);
        result.textContent = 'Inspecting native sources…';
        try {
          const response = await api('/projects/' + encodeURIComponent(projectSelect.value) + '/tracy/inspect');
          const inspection = response.result;
          result.textContent = 'Status: ' + inspection.status + '. Native source files: ' + inspection.nativeSourceCount +
            '. Missing: ' + ((inspection.missingRequirements || []).join(', ') || 'none');
        } catch (error) { result.textContent = 'Inspection failed: ' + error.message; }
        finally { setBusy(false); }
      });
      generateButton.addEventListener('click', async () => {
        if (!projectSelect.value) return;
        setBusy(true);
        result.textContent = 'Generating separate overlay…';
        try {
          const response = await api('/projects/' + encodeURIComponent(projectSelect.value) + '/tracy/generate-integration', {
            method: 'POST', body: JSON.stringify({ targetName: 'astra_game' }),
          });
          result.textContent = 'Generated ' + response.result.outputDirectory + '. Review its README and manually include the CMake overlay; no project source files were changed.';
        } catch (error) { result.textContent = 'Generation failed: ' + error.message; }
        finally { setBusy(false); }
      });
    }
    list.append(card);
  }
  root.querySelector('#refresh-integrations').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Checking…';
    try { await renderIntegrations({ api, root }); }
    catch (error) { const message = document.createElement('p'); message.className = 'run-result failure'; message.textContent = error.message; root.append(message); }
    finally { const current = root.querySelector('#refresh-integrations'); if (current) { current.disabled = false; current.textContent = 'Refresh status'; } }
  });
}
