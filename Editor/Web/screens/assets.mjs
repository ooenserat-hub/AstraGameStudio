const MODEL_EXTENSIONS = new Set(['.glb', '.gltf', '.obj', '.stl']);

function drawPreview(canvas, preview) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable');
  let yaw = 0.65, pitch = -0.35, zoom = 1.8, dragging = false, lastX = 0, lastY = 0;
  const project = ([x, y, z]) => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const rx = x * cy - z * sy, rz = x * sy + z * cy;
    const ry = y * cp - rz * sp, depth = y * sp + rz * cp + 3.2;
    const scale = Math.min(canvas.clientWidth, canvas.clientHeight) * 0.62 * zoom / depth;
    return [canvas.clientWidth / 2 + rx * scale, canvas.clientHeight / 2 - ry * scale, depth];
  };
  const render = () => {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    const points = preview.positions.map(project), triangles = [];
    for (let i = 0; i < preview.indices.length; i += 3) {
      const a = points[preview.indices[i]], b = points[preview.indices[i + 1]], c = points[preview.indices[i + 2]];
      triangles.push({ a, b, c, depth: (a[2] + b[2] + c[2]) / 3 });
    }
    triangles.sort((a, b) => b.depth - a.depth);
    for (const t of triangles) {
      ctx.beginPath(); ctx.moveTo(t.a[0], t.a[1]); ctx.lineTo(t.b[0], t.b[1]); ctx.lineTo(t.c[0], t.c[1]); ctx.closePath();
      ctx.fillStyle = 'rgba(112,91,220,.22)'; ctx.strokeStyle = 'rgba(126,110,235,.95)'; ctx.lineWidth = 1;
      ctx.fill(); ctx.stroke();
    }
  };
  canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    yaw += (e.clientX - lastX) * .012; pitch = Math.max(-1.45, Math.min(1.45, pitch + (e.clientY - lastY) * .012));
    lastX = e.clientX; lastY = e.clientY; render();
  });
  canvas.addEventListener('pointerup', () => { dragging = false; });
  canvas.addEventListener('pointercancel', () => { dragging = false; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(.5, Math.min(5, zoom * (e.deltaY < 0 ? 1.1 : .9))); render(); }, { passive: false });
  render();
}

export async function renderAssets({ api, root }) {
  const projects = (await api('/projects')).items || [];
  root.innerHTML = `
    <div class="heading"><div><div class="section-kicker">Content pipeline · Asset intelligence</div><h1>Asset Studio</h1>
    <p class="muted">Index, search, inspect and preview assets inside your local game projects.</p></div><span class="pill">Local · Read only inspection</span></div>
    <section class="panel">
      <div class="heading"><div><h2>Project inventory</h2><p class="muted">Scan registers metadata only. Original files are not copied or modified.</p></div>
      <button id="asset-scan" class="primary" type="button">Scan & index project</button></div>
      <label class="field">Active project<select id="asset-project"><option value="">Choose project</option></select></label>
      <p id="asset-message" class="muted" role="status" aria-live="polite">Choose a project to load its asset catalog.</p>
      <div id="asset-metrics" class="grid"></div>
    </section>
    <section class="panel">
      <div class="heading"><div><h2>Asset catalog</h2><p class="muted">Search paths, filter by type, then inspect supported 3D models.</p></div><span id="asset-count" class="pill">0 assets</span></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));margin-bottom:16px">
        <label class="field">Search assets<input id="asset-search" type="search" placeholder="Name, path or extension…"></label>
        <label class="field">Asset type<select id="asset-filter"><option value="">All types</option></select></label>
      </div>
      <div id="asset-list"><div class="empty-state"><strong>No project selected</strong><span>Select a project to view its catalog.</span></div></div>
    </section>
    <section class="panel"><h2>Asset inspector</h2><div id="asset-inspector"><div class="empty-state"><strong>Nothing selected</strong><span>Choose Inspect on a supported 3D model or select an asset row.</span></div></div></section>`;
  const projectSelect = root.querySelector('#asset-project');
  const scanButton = root.querySelector('#asset-scan');
  const search = root.querySelector('#asset-search');
  const filter = root.querySelector('#asset-filter');
  const list = root.querySelector('#asset-list');
  const inspector = root.querySelector('#asset-inspector');
  const message = root.querySelector('#asset-message');
  const metrics = root.querySelector('#asset-metrics');
  const count = root.querySelector('#asset-count');
  let allAssets = [];
  for (const project of projects) {
    const option = document.createElement('option'); option.value = project.id; option.textContent = project.name; projectSelect.append(option);
  }
  function status(text, error = false) { message.textContent = text; message.className = error ? 'muted error' : 'muted'; }
  function empty(target, title, detail) {
    const state = document.createElement('div'); state.className = 'empty-state';
    const heading = document.createElement('strong'); heading.textContent = title;
    const description = document.createElement('span'); description.textContent = detail;
    state.append(heading, description); target.replaceChildren(state);
  }
  function addMetric(label, value) {
    const card = document.createElement('article'); card.className = 'metric';
    const caption = document.createElement('span'); caption.textContent = label;
    const number = document.createElement('strong'); number.textContent = String(value);
    card.append(caption, number); metrics.append(card);
  }
  function renderList() {
    const query = search.value.trim().toLowerCase(), type = filter.value;
    const visible = allAssets.filter(item => {
      const metadata = item.metadata || {};
      const haystack = [item.relative_path, item.asset_type, metadata.extension, metadata.mimeType].filter(Boolean).join(' ').toLowerCase();
      return (!query || haystack.includes(query)) && (!type || item.asset_type === type);
    });
    count.textContent = visible.length + ' / ' + allAssets.length + ' assets';
    list.replaceChildren();
    if (!visible.length) { empty(list, allAssets.length ? 'No matching assets' : 'Catalog is empty', allAssets.length ? 'Change the search or type filter.' : 'Run Scan & index project to discover project files.'); return; }
    for (const item of visible) {
      const metadata = item.metadata || {}, ext = String(metadata.extension || item.relative_path.split('.').pop() || '').toLowerCase();
      const row = document.createElement('article'); row.className = 'row';
      const info = document.createElement('div'); info.className = 'task-meta';
      const path = document.createElement('strong'); path.textContent = item.relative_path;
      const detail = document.createElement('small');
      const size = Number.isFinite(metadata.sizeBytes) ? metadata.sizeBytes.toLocaleString() + ' bytes' : 'Size unavailable';
      detail.textContent = [item.asset_type, ext, size, metadata.mimeType].filter(Boolean).join(' · ');
      info.append(path, detail); row.append(info);
      const actions = document.createElement('div'); actions.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap';
      const tag = document.createElement('span'); tag.className = 'pill'; tag.textContent = 'Indexed'; actions.append(tag);
      if (MODEL_EXTENSIONS.has(ext.startsWith('.') ? ext : '.' + ext)) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Inspect'; button.addEventListener('click', () => inspect(item, button)); actions.append(button);
      }
      row.append(actions);
      row.addEventListener('click', e => { if (e.target.closest('button')) return; showRecord(item); });
      list.append(row);
    }
  }
  function showRecord(item) {
    inspector.replaceChildren();
    const title = document.createElement('strong'); title.textContent = item.relative_path; inspector.append(title);
    const pre = document.createElement('pre'); pre.className = 'run-result'; pre.textContent = JSON.stringify({ assetType: item.asset_type, metadata: item.metadata || {}, createdAt: item.created_at, updatedAt: item.updated_at }, null, 2); inspector.append(pre);
  }
  async function inspect(item, button) {
    button.disabled = true; button.textContent = 'Inspecting…';
    try {
      const result = await api('/discovery/inspect-model', { method: 'POST', body: JSON.stringify({ projectId: projectSelect.value, relativePath: item.relative_path }) });
      const model = result.model; inspector.replaceChildren();
      const title = document.createElement('strong'); title.textContent = model.path + ' · ' + model.format; inspector.append(title);
      const grid = document.createElement('div'); grid.className = 'grid'; grid.style.marginTop = '14px';
      for (const [key, value] of Object.entries(model)) {
        if (['path', 'format', 'note', 'bounds'].includes(key) || value === null) continue;
        const card = document.createElement('article'); card.className = 'metric';
        const label = document.createElement('span'); label.textContent = key.replace(/[A-Z]/g, c => ' ' + c.toLowerCase());
        const number = document.createElement('strong'); number.textContent = String(value); card.append(label, number); grid.append(card);
      }
      inspector.append(grid);
      if (model.bounds) { const bounds = document.createElement('p'); bounds.className = 'helper'; bounds.textContent = 'Bounds: ' + JSON.stringify(model.bounds); inspector.append(bounds); }
      if (model.note) { const note = document.createElement('p'); note.className = 'helper'; note.textContent = model.note; inspector.append(note); }
      const previewButton = document.createElement('button'); previewButton.type = 'button'; previewButton.className = 'primary'; previewButton.textContent = 'Load interactive 3D preview';
      const canvas = document.createElement('canvas'); canvas.className = 'obj-preview-canvas'; canvas.setAttribute('aria-label', 'Interactive 3D model preview');
      const help = document.createElement('p'); help.className = 'helper'; help.textContent = 'Drag to rotate · Scroll to zoom';
      previewButton.addEventListener('click', async () => {
        previewButton.disabled = true; previewButton.textContent = 'Loading geometry…';
        try {
          const payload = await api('/discovery/preview-geometry', { method: 'POST', body: JSON.stringify({ projectId: projectSelect.value, relativePath: item.relative_path }) });
          inspector.append(canvas, help); drawPreview(canvas, payload.preview); previewButton.textContent = 'Preview loaded'; status('Geometry decoded and rendered locally: ' + payload.preview.format);
        } catch (error) { status(error.message, true); previewButton.disabled = false; previewButton.textContent = 'Retry 3D preview'; }
      });
      inspector.append(previewButton);
      status('Model metadata inspected successfully.');
    } catch (error) { status(error.message, true); }
    finally { button.disabled = false; button.textContent = 'Inspect'; }
  }
  async function refresh() {
    if (!projectSelect.value) { allAssets = []; metrics.replaceChildren(); renderList(); return; }
    const items = (await api('/assets?projectId=' + encodeURIComponent(projectSelect.value))).items || [];
    allAssets = items;
    const types = [...new Set(items.map(x => x.asset_type).filter(Boolean))].sort();
    const previous = filter.value; filter.replaceChildren();
    const all = document.createElement('option'); all.value = ''; all.textContent = 'All types'; filter.append(all);
    for (const type of types) { const option = document.createElement('option'); option.value = type; option.textContent = type; filter.append(option); }
    filter.value = types.includes(previous) ? previous : '';
    metrics.replaceChildren();
    const models = items.filter(item => MODEL_EXTENSIONS.has('.' + String(item.metadata?.extension || item.relative_path.split('.').pop()).replace(/^\./, '').toLowerCase())).length;
    addMetric('Total indexed assets', items.length); addMetric('3D models', models); addMetric('Asset categories', types.length);
    renderList();
  }
  projectSelect.addEventListener('change', () => { inspector.replaceChildren(); empty(inspector, 'Nothing selected', 'Choose Inspect on a supported 3D model.'); refresh().catch(error => status(error.message, true)); });
  search.addEventListener('input', renderList); filter.addEventListener('change', renderList);
  scanButton.addEventListener('click', async () => {
    if (!projectSelect.value) return status('Choose a project first.', true);
    scanButton.disabled = true; scanButton.textContent = 'Scanning…'; status('Scanning project and updating asset metadata…');
    try {
      const result = await api('/discovery/register', { method: 'POST', body: JSON.stringify({ projectId: projectSelect.value }) });
      await refresh();
      status('Scan complete: ' + result.registered + ' new, ' + result.updated + ' updated, ' + result.unchanged + ' unchanged. ' + result.scannedFiles + ' files scanned.');
    } catch (error) { status(error.message, true); }
    finally { scanButton.disabled = false; scanButton.textContent = 'Scan & index project'; }
  });
  if (!projects.length) {
    projectSelect.disabled = true; scanButton.disabled = true;
    status('Create a project before using Asset Studio.');
    empty(list, 'No projects available', 'Create a project workspace first.');
  } else await refresh();
}
