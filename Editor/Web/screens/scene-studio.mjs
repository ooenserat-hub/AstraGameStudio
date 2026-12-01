import { createCamera, screenToWorld, zoomAt, panBy } from '/scene-camera.mjs';
import { groupForObject } from '/scene-groups.mjs';
import { hierarchyState, orderedObjects } from '/scene-hierarchy.mjs';
import { SceneTransactionEngine } from '/scene-transactions.mjs';

function newObject(type, index) {
  return { id: 'obj-' + crypto.randomUUID(), type, x: 150 + index * 24, y: 120 + index * 18, width: 90, height: 70, color: ['#6657d9','#22a06b','#e18a35','#2878c7'][index % 4] };
}

export async function renderSceneStudio({ api, root }) {
  const projects = (await api('/projects')).items || [];
  root.innerHTML = `
    <div class="heading"><div><div class="section-kicker">2D composition · Scene documents</div><h1>Scene Studio</h1><p class="muted">Create and edit simple 2D scenes, place primitive objects, and save them to your local project database.</p></div><span class="pill">Scene format v3 · Transactional hierarchy</span></div>
    <section class="panel">
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr))">
        <label class="field">Project<select id="scene-project"><option value="">Choose project</option></select></label>
        <label class="field">Saved scene<select id="scene-list"><option value="">New scene</option></select></label>
        <label class="field">Scene name<input id="scene-name" maxlength="80" value="Untitled Scene"></label>
      </div>
      <div class="actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <button id="scene-new" type="button">New scene</button><button id="scene-load" type="button">Load selected</button><button id="scene-undo" type="button" disabled>Undo</button><button id="scene-redo" type="button" disabled>Redo</button><button id="scene-save" class="primary" type="button">Save scene</button><button id="scene-history" type="button" disabled>Version history</button><button id="scene-run" type="button">Run scene</button>
      </div>
      <p id="scene-message" class="muted" role="status" aria-live="polite"></p>
      <section id="scene-history-panel" class="panel" hidden style="margin-top:12px"><div class="heading"><div><h2>Version history</h2><p class="muted">Verified saved snapshots. Compare or restore a revision without rewriting the audit trail.</p></div><button id="scene-history-refresh" type="button">Refresh</button></div><p id="scene-history-status" class="helper" aria-live="polite"></p><div id="scene-history-versions" class="task-list"></div><div id="scene-history-diff" class="helper" aria-live="polite"></div></section>
    </section>
    <div class="grid" style="grid-template-columns:minmax(0,2fr) minmax(230px,1fr);align-items:start">
      <section class="panel"><div class="heading"><div><h2>Scene viewport</h2><p class="muted">Select and drag objects to reposition them. Use Undo/Redo or Ctrl+Z / Ctrl+Y. This is a 2D editor viewport, not an Unreal viewport.</p></div><span id="scene-object-count" class="pill">0 objects</span></div>
        <canvas id="scene-canvas" width="900" height="560" style="display:block;width:100%;height:auto;min-height:280px;background:#111827;border:1px solid #344054;border-radius:12px;touch-action:none" aria-label="2D scene viewport"></canvas>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button id="camera-zoom-out" type="button" aria-label="Zoom out">−</button><button id="camera-zoom-in" type="button" aria-label="Zoom in">+</button><button id="camera-reset" type="button">Reset view</button><button id="camera-pan-toggle" type="button" aria-pressed="false">Pan view</button><span id="camera-status" class="helper">100% · Scroll to zoom · Space+drag to pan</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button data-add="rect" type="button">Add rectangle</button><button data-add="circle" type="button">Add circle</button><button data-add="triangle" type="button">Add triangle</button><button id="layer-up" type="button" disabled>Bring forward</button><button id="layer-down" type="button" disabled>Send backward</button><button id="layer-front" type="button" disabled>Bring to front</button><button id="layer-back" type="button" disabled>Send to back</button><button id="scene-delete" type="button">Delete selected</button><select id="group-select" aria-label="Scene group"><option value="">No group selected</option></select><button id="group-create" type="button">Group all ungrouped</button><button id="group-ungroup" type="button">Ungroup selected</button><button id="group-visibility" type="button">Hide group</button><button id="group-lock" type="button">Lock group</button></div>
      </section>
      <section class="panel"><h2>Object properties</h2><div id="scene-properties"><div class="empty-state"><strong>No object selected</strong><span>Add an object or select one in the viewport.</span></div></div></section>
    </div>`;
  const $ = selector => root.querySelector(selector);
  const projectSelect = $('#scene-project'), sceneList = $('#scene-list'), canvas = $('#scene-canvas'), ctx = canvas.getContext('2d');
  const message = $('#scene-message'), properties = $('#scene-properties');
  for (const project of projects) { const option = document.createElement('option'); option.value = project.id; option.textContent = project.name; projectSelect.append(option); }
  let transactionEngine = new SceneTransactionEngine({ version: 2, width: 900, height: 560, background: '#182235', groups: [], objects: [] });
  let scene = transactionEngine.getSnapshot().scene;
  let sceneRevision = null;
  let durableHistory = { canUndo:false, canRedo:false };
  let selectedId = null;
  let drag = null;
  let pan = null;
  let spaceDown = false;
  let panMode = false;
  let camera = createCamera();
  const selected = () => scene.objects.find(item => item.id === selectedId) || null;
  function resetTransactionEngine(nextScene) {
    transactionEngine = new SceneTransactionEngine(nextScene);
    scene = transactionEngine.getSnapshot().scene;
    updateHistoryButtons();
  }
  function transact(operations) {
    const result = transactionEngine.execute({ id: crypto.randomUUID(), expectedRevision: transactionEngine.revision, operations });
    scene = result.scene;
    updateHistoryButtons();
    return result;
  }
  function updateHistoryButtons() {
    $('#scene-undo').disabled = !transactionEngine.canUndo && !durableHistory.canUndo;
    $('#scene-redo').disabled = !transactionEngine.canRedo && !durableHistory.canRedo;
  }
  async function refreshDurableHistory() {
    $('#scene-history').disabled = !projectSelect.value || !sceneList.value || !Number.isSafeInteger(sceneRevision);
    if (!projectSelect.value || !sceneList.value || !Number.isSafeInteger(sceneRevision)) {
      durableHistory = { canUndo:false, canRedo:false }; updateHistoryButtons(); return;
    }
    durableHistory = await api('/scenes/' + encodeURIComponent(sceneList.value) + '/history?projectId=' + encodeURIComponent(projectSelect.value));
    updateHistoryButtons();
  }
  async function refreshHistoryTimeline() {
    const panel = $('#scene-history-panel'), list = $('#scene-history-versions'), output = $('#scene-history-diff');
    if (!sceneList.value || !projectSelect.value) { $('#scene-history-status').textContent = 'Save or load a scene to inspect its versions.'; return; }
    $('#scene-history-status').textContent = 'Loading verified snapshots…'; list.replaceChildren(); output.replaceChildren();
    try {
      const data = await api('/scenes/' + encodeURIComponent(sceneList.value) + '/history/versions?projectId=' + encodeURIComponent(projectSelect.value));
      if (!data.valid) throw new Error('History integrity check failed at revision ' + data.failedRevision + '. Restore from Recovery instead.');
      $('#scene-history-status').textContent = data.versions.length + ' verified snapshots · current revision ' + data.currentRevision;
      for (const version of data.versions) {
        const card = document.createElement('article'); card.className = 'task-card';
        const title = document.createElement('strong'); title.textContent = 'Revision ' + version.revision + ' · ' + version.operationType;
        const meta = document.createElement('p'); meta.className = 'helper'; meta.textContent = new Date(version.createdAt).toLocaleString() + ' · ' + version.transactionId;
        const actions = document.createElement('div'); actions.className = 'actions';
        const compare = document.createElement('button'); compare.type = 'button'; compare.textContent = 'Compare with current';
        compare.disabled = version.revision === data.currentRevision;
        compare.addEventListener('click', async () => {
          try {
            const diff = await api('/scenes/' + encodeURIComponent(sceneList.value) + '/history/diff?projectId=' + encodeURIComponent(projectSelect.value) + '&fromRevision=' + version.revision + '&toRevision=' + data.currentRevision);
            output.replaceChildren();
            const heading = document.createElement('strong'); heading.textContent = 'Revision ' + version.revision + ' → ' + data.currentRevision + ' · ' + diff.changes.length + ' changes'; output.append(heading);
            if (!diff.changes.length) { const empty=document.createElement('p'); empty.textContent='No structural differences.'; output.append(empty); }
            for (const change of diff.changes) { const line=document.createElement('p'); line.textContent=change.type.toUpperCase()+' · '+change.path; output.append(line); }
            if (diff.truncated) { const note=document.createElement('p'); note.textContent='Diff limited to the first 1,000 changes.'; output.append(note); }
          } catch (error) { $('#scene-history-status').textContent = error.message; }
        });
        const restore = document.createElement('button'); restore.type = 'button'; restore.textContent = 'Restore this version'; restore.disabled = version.revision === data.currentRevision;
        restore.addEventListener('click', async () => {
          if (!window.confirm('Restore revision ' + version.revision + '? The current scene will remain in history and a new revision will be created.')) return;
          restore.disabled = true;
          try {
            const result = await api('/scenes/' + encodeURIComponent(sceneList.value) + '/history/restore', { method:'POST', body:JSON.stringify({ projectId:projectSelect.value, revision:version.revision, expectedRevision:sceneRevision, transactionId:crypto.randomUUID() }) });
            sceneRevision = result.scene.revision; resetTransactionEngine(result.scene.scene); durableHistory = result.history || await api('/scenes/' + encodeURIComponent(sceneList.value) + '/history?projectId=' + encodeURIComponent(projectSelect.value));
            selectedId = null; draw(); renderProperties(); await refreshHistoryTimeline(); status('Revision ' + version.revision + ' restored as new revision ' + sceneRevision + '.');
          } catch (error) { $('#scene-history-status').textContent = error.message; restore.disabled = false; }
        });
        actions.append(compare, restore); card.append(title, meta, actions); list.append(card);
      }
    } catch (error) { $('#scene-history-status').textContent = error.message; }
  }
  async function durableHistoryAction(action) {
    if (!sceneList.value || !Number.isSafeInteger(sceneRevision)) return status('Save this scene before using durable history.', true);
    const button = action === 'undo' ? $('#scene-undo') : $('#scene-redo');
    button.disabled = true;
    try {
      const result = await api('/scenes/' + encodeURIComponent(sceneList.value) + '/history', {
        method:'POST',
        body:JSON.stringify({ projectId:projectSelect.value, action, expectedRevision:sceneRevision, transactionId:crypto.randomUUID() })
      });
      sceneRevision = result.scene.revision;
      resetTransactionEngine(result.scene.scene);
      durableHistory = result.history;
      if (selectedId && !scene.objects.some(item => item.id === selectedId)) selectedId = null;
      draw(); renderProperties(); updateHistoryButtons();
      status(action === 'undo' ? 'Saved scene revision undone. New revision ' + sceneRevision + '.' : 'Saved scene revision restored. New revision ' + sceneRevision + '.');
    } catch(error) {
      await refreshDurableHistory().catch(() => {});
      status(error.message, true);
    } finally { updateHistoryButtons(); }
  }
  async function undo() {
    if (transactionEngine.canUndo) {
      const result = transactionEngine.undo();
      if (!result.changed) return;
      scene = result.scene;
      if (selectedId && !scene.objects.some(item => item.id === selectedId)) selectedId = null;
      draw(); renderProperties(); updateHistoryButtons(); status('Local transaction undone. Save to persist.');
      return;
    }
    if (durableHistory.canUndo) await durableHistoryAction('undo');
  }
  async function redo() {
    if (transactionEngine.canRedo) {
      const result = transactionEngine.redo();
      if (!result.changed) return;
      scene = result.scene;
      draw(); renderProperties(); updateHistoryButtons(); status('Local transaction restored. Save to persist.');
      return;
    }
    if (durableHistory.canRedo) await durableHistoryAction('redo');
  }
  function updateLayerButtons() {
    const index = scene.objects.findIndex(item => item.id === selectedId);
    const valid = index >= 0 && scene.objects.every(object => !hierarchyState(scene, object).locked);
    $('#layer-up').disabled = !valid || index === scene.objects.length - 1;
    $('#layer-down').disabled = !valid || index === 0;
    $('#layer-front').disabled = !valid || index === scene.objects.length - 1;
    $('#layer-back').disabled = !valid || index === 0;
  }
  function moveLayer(destination) {
    const from = scene.objects.findIndex(item => item.id === selectedId);
    if (from < 0) return;
    const to = Math.max(0, Math.min(scene.objects.length - 1, destination(from)));
    if (to === from) return;
    const reordered = [...scene.objects];
    const [item] = reordered.splice(from, 1);
    reordered.splice(to, 0, item);
    try { transact([{ type: 'REORDER_OBJECTS', objectIds: reordered.map(object => object.id) }]); draw(); status('Layer order committed. Save the scene to persist it.'); }
    catch(error) { status(error.message,true); }
  }
  function pointInObject(x, y, item) {
    if (item.type === 'circle') {
      const rx = item.width / 2, ry = item.height / 2;
      if (!rx || !ry) return false;
      return ((x - item.x - rx) / rx) ** 2 + ((y - item.y - ry) / ry) ** 2 <= 1;
    }
    if (item.type === 'triangle') {
      const ax = item.x + item.width / 2, ay = item.y;
      const bx = item.x + item.width, by = item.y + item.height;
      const cx = item.x, cy = item.y + item.height;
      const cross = (px, py, x1, y1, x2, y2) => (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
      const d1 = cross(x,y,ax,ay,bx,by), d2 = cross(x,y,bx,by,cx,cy), d3 = cross(x,y,cx,cy,ax,ay);
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    }
    return x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height;
  }
  function status(text, error = false) { message.textContent = text; message.className = error ? 'muted error' : 'muted'; }
  function updateCameraStatus() { $('#camera-status').textContent = Math.round(camera.zoom * 100) + '% · Scroll to zoom · Space+drag to pan'; }
  function setCamera(next) { camera = next; updateCameraStatus(); draw(); }
  function draw() {
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = scene.background; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(camera.zoom,0,0,camera.zoom,camera.x,camera.y);
    ctx.fillStyle = scene.background; ctx.fillRect(0,0,scene.width,scene.height);
    ctx.strokeStyle = '#ffffff12'; ctx.lineWidth = 1 / camera.zoom;
    for (let x = 0; x <= scene.width; x += 30) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,scene.height); ctx.stroke(); }
    for (let y = 0; y <= scene.height; y += 30) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(scene.width,y); ctx.stroke(); }
    for (const item of orderedObjects(scene)) {
      const state = hierarchyState(scene, item);
      if (!state.visible) continue;
      ctx.fillStyle = item.color; ctx.strokeStyle = item.id === selectedId ? '#ffffff' : '#0b1020'; ctx.lineWidth = item.id === selectedId ? 3 : 1.5;
      ctx.beginPath();
      if (item.type === 'circle') ctx.ellipse(item.x + item.width/2, item.y + item.height/2, Math.max(1,item.width/2), Math.max(1,item.height/2), 0, 0, Math.PI*2);
      else if (item.type === 'triangle') { ctx.moveTo(item.x+item.width/2,item.y); ctx.lineTo(item.x+item.width,item.y+item.height); ctx.lineTo(item.x,item.y+item.height); ctx.closePath(); }
      else ctx.rect(item.x,item.y,item.width,item.height);
      ctx.fill(); ctx.stroke();
    }
    ctx.setTransform(1,0,0,1,0,0);
    $('#scene-object-count').textContent = scene.objects.length + ' objects';
    updateLayerButtons();
    renderGroupControls();
    updateCameraStatus();
  }
  function renderGroupControls() {
    const select = $('#group-select'), previous = select.value;
    select.replaceChildren(new Option('No group selected', ''));
    for (const group of scene.groups || []) select.append(new Option(group.name + (group.locked ? ' · Locked' : '') + (!group.visible ? ' · Hidden' : ''), group.id));
    const selectedGroup = selected() ? groupForObject(scene, selected()) : null;
    select.value = selectedGroup?.id || (scene.groups.some(group => group.id === previous) ? previous : '');
    const group = scene.groups.find(item => item.id === select.value);
    $('#group-ungroup').disabled = !selectedGroup;
    $('#group-visibility').disabled = !group;
    $('#group-lock').disabled = !group;
    $('#group-visibility').textContent = group?.visible ? 'Hide group' : 'Show group';
    $('#group-lock').textContent = group?.locked ? 'Unlock group' : 'Lock group';
  }
  function renderProperties() {
    const item = selected(); properties.replaceChildren();
    if (!item) { const empty = document.createElement('div'); empty.className = 'empty-state'; const h = document.createElement('strong'); h.textContent = 'No object selected'; const p = document.createElement('span'); p.textContent = 'Select an object to edit its position, size and color.'; empty.append(h,p); properties.append(empty); return; }
    const locked = hierarchyState(scene, item).locked;
    const form = document.createElement('div'); form.className = 'task-form';
    const fields = [['x','Position X'],['y','Position Y'],['width','Width'],['height','Height']];
    for (const [key,label] of fields) {
      const wrap = document.createElement('label'); wrap.className = 'field'; wrap.textContent = label;
      const input = document.createElement('input'); input.type = 'number'; input.min = key === 'width' || key === 'height' ? '1' : '0'; input.max = key === 'x' || key === 'width' ? String(scene.width) : String(scene.height); input.value = item[key]; input.disabled = locked; input.addEventListener('change', () => { if (locked) return; const value = Number(input.value); if (!Number.isFinite(value)) return; const next = Math.max(key === 'x' || key === 'y' ? 0 : 1, Math.min(key === 'x' || key === 'width' ? scene.width : scene.height, value)); const patch = { [key]: next }; if (key === 'x') patch.x = Math.min(next, scene.width-item.width); if (key === 'y') patch.y = Math.min(next, scene.height-item.height); if (key === 'width') { patch.width = Math.min(next, scene.width); patch.x = Math.min(item.x, scene.width-patch.width); } if (key === 'height') { patch.height = Math.min(next, scene.height); patch.y = Math.min(item.y, scene.height-patch.height); } try { transact([{ type: 'SET_OBJECT_PROPERTIES', objectId: item.id, patch }]); draw(); renderProperties(); } catch(error) { status(error.message,true); } });
      wrap.append(input); form.append(wrap);
    }
    const colorWrap = document.createElement('label'); colorWrap.className = 'field'; colorWrap.textContent = 'Fill color';
    const color = document.createElement('input'); color.type = 'color'; color.value = item.color; color.disabled = locked; color.addEventListener('change', () => { try { transact([{ type: 'SET_OBJECT_PROPERTIES', objectId: item.id, patch: { color: color.value } }]); draw(); renderProperties(); } catch(error) { status(error.message,true); } }); colorWrap.append(color); form.append(colorWrap);
    const kind = document.createElement('p'); kind.className = 'helper'; kind.textContent = 'Type: ' + item.type + ' · ID: ' + item.id; form.append(kind); properties.append(form);
  }
  function add(type) { if (!projectSelect.value) return status('Choose a project first.', true); if (scene.objects.length >= 500) return status('Scene object limit reached.', true); const item = { ...newObject(type,scene.objects.length), groupId:null, order:scene.objects.length }; try { transact([{ type:'CREATE_OBJECT', object:item }]); selectedId=item.id; draw(); renderProperties(); status(type + ' added as a scene transaction. Save to persist.'); } catch(error) { status(error.message,true); } }
  async function refreshList(selectId = '') {
    if (!projectSelect.value) { sceneList.replaceChildren(new Option('New scene','')); return; }
    const data = await api('/scenes?projectId=' + encodeURIComponent(projectSelect.value));
    sceneList.replaceChildren(new Option('New scene',''));
    for (const item of data.items) { const option = new Option(item.name,item.id); sceneList.append(option); }
    sceneList.value = selectId;
  }
  projectSelect.addEventListener('change', async () => { try { await refreshList(); resetTransactionEngine({version:2,width:900,height:560,background:'#182235',groups:[],objects:[]}); sceneRevision=null; durableHistory={canUndo:false,canRedo:false}; $('#scene-history').disabled=true; $('#scene-history-panel').hidden=true; selectedId=null; draw(); renderProperties(); status('Project changed. Create a new scene or load a saved one.'); } catch(error) { status(error.message,true); } });
  $('#scene-undo').addEventListener('click', undo); $('#scene-redo').addEventListener('click', redo);
  $('#scene-history').addEventListener('click', async () => { const panel=$('#scene-history-panel'); panel.hidden=!panel.hidden; if(!panel.hidden) await refreshHistoryTimeline(); });
  $('#scene-history-refresh').addEventListener('click', refreshHistoryTimeline);
  $('#layer-up').addEventListener('click', () => moveLayer(index => index + 1));
  $('#layer-down').addEventListener('click', () => moveLayer(index => index - 1));
  $('#layer-front').addEventListener('click', () => moveLayer(() => scene.objects.length - 1));
  $('#layer-back').addEventListener('click', () => moveLayer(() => 0));
  $('#group-create').addEventListener('click', () => {
    const members = scene.objects.filter(item => !item.groupId);
    if (!members.length) return status('No ungrouped objects to group.', true);
    if (scene.groups.length >= 100) return status('Group limit reached.', true);
    const id = 'group-' + crypto.randomUUID();
    try { transact([{ type:'CREATE_GROUP', group:{id,name:'Group ' + (scene.groups.length + 1),parentId:null,order:scene.groups.length}, objectIds:members.map(item => item.id) }]);
      draw(); $('#group-select').value = id; renderGroupControls(); status('Grouped ' + members.length + ' objects in one atomic transaction. Save to persist.');
    } catch(error) { status(error.message,true); }
  });
  $('#group-select').addEventListener('change', () => {
    const group = scene.groups.find(item => item.id === $('#group-select').value);
    if (group) selectedId = scene.objects.find(item => item.groupId === group.id)?.id || null;
    draw(); renderProperties();
  });
  $('#group-ungroup').addEventListener('click', () => {
    const group = selected() ? groupForObject(scene, selected()) : null;
    if (!group) return;
    try { transact([{ type:'UNGROUP', groupId:group.id }]); draw(); renderProperties(); status('Group dissolved transactionally; objects remain in the scene.'); } catch(error) { status(error.message,true); }
  });
  $('#group-visibility').addEventListener('click', () => {
    const group = scene.groups.find(item => item.id === $('#group-select').value); if (!group) return;
    try { transact([{ type:'SET_GROUP_STATE', groupId:group.id, patch:{ visible:!group.visible } }]); draw(); status('Group visibility transaction committed. Save to persist.'); } catch(error) { status(error.message,true); }
  });
  $('#group-lock').addEventListener('click', () => {
    const group = scene.groups.find(item => item.id === $('#group-select').value); if (!group) return;
    try { transact([{ type:'SET_GROUP_STATE', groupId:group.id, patch:{ locked:!group.locked } }]); draw(); renderProperties(); status('Group lock transaction committed. Save to persist.'); } catch(error) { status(error.message,true); }
  });
  window.addEventListener('keydown', event => { const target=event.target; if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return; if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); } });
  $('#scene-new').addEventListener('click', () => { resetTransactionEngine({version:2,width:900,height:560,background:'#182235',groups:[],objects:[]}); sceneRevision=null; durableHistory={canUndo:false,canRedo:false}; $('#scene-history').disabled=true; $('#scene-history-panel').hidden=true; selectedId=null; $('#scene-name').value='Untitled Scene'; sceneList.value=''; draw(); renderProperties(); status('New empty scene ready.'); });
  $('#scene-load').addEventListener('click', async () => {
    if (!projectSelect.value || !sceneList.value) return status('Choose a project and a saved scene.',true);
    try { const data=await api('/scenes/'+encodeURIComponent(sceneList.value)+'?projectId='+encodeURIComponent(projectSelect.value)); resetTransactionEngine(data.scene.scene); sceneRevision=data.scene.revision; $('#scene-name').value=data.scene.name; selectedId=null; await refreshDurableHistory(); $('#scene-history').disabled=false; draw(); renderProperties(); status('Scene v3 loaded at durable revision '+sceneRevision+'.'); } catch(error) { status(error.message,true); }
  });
  $('#scene-save').addEventListener('click', async () => {
    if (!projectSelect.value) return status('Choose a project before saving.',true);
    const name=$('#scene-name').value.trim(); if (!name) return status('Scene name is required.',true);
    const button=$('#scene-save'); button.disabled=true;
    try {
      const transactionId=crypto.randomUUID();
      const operationJournal=transactionEngine.getJournal();
      const body={projectId:projectSelect.value,name,scene,transactionId,operationJournal};
      const saved=sceneList.value
        ? await api('/scenes/'+encodeURIComponent(sceneList.value),{method:'PUT',body:JSON.stringify({...body,expectedRevision:sceneRevision})})
        : await api('/scenes',{method:'POST',body:JSON.stringify(body)});
      sceneRevision=saved.scene.revision;
      transactionEngine.acknowledgeJournal();
      await refreshList(saved.scene.id); await refreshDurableHistory(); $('#scene-history').disabled=false; if (!$('#scene-history-panel').hidden) await refreshHistoryTimeline(); status('Saved revision '+sceneRevision+' of "'+saved.scene.name+'".');
    } catch(error) { status(error.message,true); }
    finally { button.disabled=false; }
  });
  for (const button of root.querySelectorAll('[data-add]')) button.addEventListener('click',()=>add(button.dataset.add));
  $('#scene-run').addEventListener('click',()=>{ if(!projectSelect.value||!sceneList.value){status('Save the scene first, then run it.',true);return;} const url='/scene/?projectId='+encodeURIComponent(projectSelect.value)+'&sceneId='+encodeURIComponent(sceneList.value); window.open(url,'_blank','noopener'); });
  $('#scene-delete').addEventListener('click',()=>{ if(!selectedId)return; try { transact([{type:'DELETE_OBJECT',objectId:selectedId}]); selectedId=null; draw(); renderProperties(); status('Object deletion committed. Save to persist.'); } catch(error) { status(error.message,true); } });
  function canvasPoint(event) { const rect=canvas.getBoundingClientRect(); return { x:(event.clientX-rect.left)*canvas.width/rect.width, y:(event.clientY-rect.top)*canvas.height/rect.height }; }
  function worldPoint(event) { return screenToWorld(canvasPoint(event),camera); }
  canvas.addEventListener('pointerdown',event=>{
    if (event.button === 1 || event.button === 2 || (event.button === 0 && (spaceDown || panMode))) {
      const point=canvasPoint(event); pan={pointerId:event.pointerId,lastX:point.x,lastY:point.y}; canvas.setPointerCapture(event.pointerId); event.preventDefault(); return;
    }
    if (event.button !== 0) return;
    const point=worldPoint(event), hit=[...orderedObjects(scene)].reverse().find(item=>{const state=hierarchyState(scene,item);return state.visible && !state.locked && pointInObject(point.x,point.y,item);});
    selectedId=hit?.id||null; draw(); renderProperties();
    if(hit){ const group=groupForObject(scene,hit); drag={id:hit.id,pointerId:event.pointerId,startX:point.x,startY:point.y,objectX:hit.x,objectY:hit.y,moved:false,members:(group?scene.objects.filter(item=>item.groupId===group.id):[hit]).map(item=>({id:item.id,x:item.x,y:item.y}))}; canvas.setPointerCapture(event.pointerId); }
  });
  canvas.addEventListener('pointermove',event=>{
    if (pan && event.pointerId === pan.pointerId) { const point=canvasPoint(event); setCamera(panBy(camera,point.x-pan.lastX,point.y-pan.lastY)); pan.lastX=point.x; pan.lastY=point.y; return; }
    if(!drag || event.pointerId !== drag.pointerId)return; const point=worldPoint(event), item=scene.objects.find(value=>value.id===drag.id); if(!item)return;
    let dx=point.x-drag.startX,dy=point.y-drag.startY; if(Math.abs(dx)+Math.abs(dy)>1)drag.moved=true;
    const minX=Math.min(...drag.members.map(member=>member.x)),minY=Math.min(...drag.members.map(member=>member.y));
    const maxX=Math.max(...drag.members.map(member=>member.x+scene.objects.find(item=>item.id===member.id).width));
    const maxY=Math.max(...drag.members.map(member=>member.y+scene.objects.find(item=>item.id===member.id).height));
    dx=Math.max(-minX,Math.min(scene.width-maxX,dx)); dy=Math.max(-minY,Math.min(scene.height-maxY,dy));
    for (const origin of drag.members) { const member=scene.objects.find(value=>value.id===origin.id); if(member){member.x=origin.x+dx;member.y=origin.y+dy;} } draw();
  });
  function finishDrag(event, cancelled = false){ if(!drag || (event && event.pointerId !== drag.pointerId))return; const current=drag; drag=null; if(cancelled){scene=transactionEngine.getSnapshot().scene;draw();renderProperties();status('Move cancelled.');return;} if(current.moved){const items=current.members.map(origin=>{const preview=scene.objects.find(value=>value.id===origin.id);return {objectId:origin.id,patch:{x:preview.x,y:preview.y}};});scene=transactionEngine.getSnapshot().scene;try{transact([{type:'SET_OBJECT_PROPERTIES_BATCH',items}]);renderProperties();status('Object/group move committed as one atomic transaction. Save to persist.');}catch(error){scene=transactionEngine.getSnapshot().scene;status(error.message,true);}draw();}else{scene=transactionEngine.getSnapshot().scene;} }
  canvas.addEventListener('pointerup',event=>{ if(pan && event.pointerId===pan.pointerId)pan=null; finishDrag(event); });
  canvas.addEventListener('pointercancel',event=>{ if(pan && event.pointerId===pan.pointerId)pan=null; finishDrag(event,true); });
  canvas.addEventListener('contextmenu',event=>event.preventDefault());
  canvas.addEventListener('wheel',event=>{ event.preventDefault(); const point=canvasPoint(event); setCamera(zoomAt(camera,point,event.deltaY<0?1.1:1/1.1)); },{passive:false});
  $('#camera-zoom-in').addEventListener('click',()=>setCamera(zoomAt(camera,{x:canvas.width/2,y:canvas.height/2},1.2)));
  $('#camera-zoom-out').addEventListener('click',()=>setCamera(zoomAt(camera,{x:canvas.width/2,y:canvas.height/2},1/1.2)));
  $('#camera-reset').addEventListener('click',()=>setCamera(createCamera()));
  $('#camera-pan-toggle').addEventListener('click',()=>{panMode=!panMode;$('#camera-pan-toggle').setAttribute('aria-pressed',String(panMode));$('#camera-pan-toggle').textContent=panMode?'Pan mode: ON':'Pan view';});
  window.addEventListener('keydown',event=>{if(event.code==='Space' && !/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName||'')){spaceDown=true;event.preventDefault();}});
  window.addEventListener('keyup',event=>{if(event.code==='Space')spaceDown=false;});
  window.addEventListener('blur',()=>{spaceDown=false;pan=null;});
  if (!projects.length) { projectSelect.disabled=true; $('#scene-save').disabled=true; status('Create a project before using Scene Studio.'); }
  draw(); renderProperties();
}
