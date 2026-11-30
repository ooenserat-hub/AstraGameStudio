import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createAstraApi } from '../Platform/Api/server.mjs';

const chromeCandidates = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
let chromePath = null;
for (const candidate of chromeCandidates) { try { await access(candidate); chromePath = candidate; break; } catch {} }

test('Scene Studio browser flow: create, drag, reorder, undo/redo, save and reload', { timeout: 60000 }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'astra-scene-e2e-'));
  const profile = path.join(temp, 'chrome-profile');
  const app = await createAstraApi({
    databasePath: path.join(temp, 'data', 'test.sqlite'),
    workspaceRoot: path.join(temp, 'workspace'),
    port: 0,
  });
  let browser;
  let socket;
  try {
    const address = await app.listen();
    const base = `http://127.0.0.1:${address.port}`;
    const created = await fetch(base + '/api/v1/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Scene E2E Fixture', targets: ['Windows'] }),
    });
    assert.equal(created.status, 201);
    const project = (await created.json()).project;

    assert.ok(chromePath, 'Chrome or Edge executable is required for browser E2E');
    browser = spawn(chromePath, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
    ], { stdio: 'ignore', windowsHide: true });

    const activePortFile = path.join(profile, 'DevToolsActivePort');
    let debugPort;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        debugPort = Number((await readFile(activePortFile, 'utf8')).split(/\r?\n/)[0]);
        if (debugPort) break;
      } catch {}
      await delay(100);
    }
    assert.ok(debugPort, 'Chrome DevTools port did not become ready');

    const targetResponse = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(base + '/')}`, { method: 'PUT' });
    assert.equal(targetResponse.status, 200);
    const target = await targetResponse.json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let commandId = 0;
    const pending = new Map();
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const entry = pending.get(message.id); pending.delete(message.id);
        message.error ? entry.reject(new Error(message.error.message)) : entry.resolve(message.result);
      }
    });
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++commandId; pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Browser evaluation failed');
      return result.result.value;
    };
    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: base + '/' });
    await evaluate(`new Promise((resolve,reject)=>{const started=Date.now();const wait=()=>{if(window.__astraReady===true){resolve(true);return;}if(Date.now()-started>10000){reject(new Error('Astra app did not finish initial navigation'));return;}setTimeout(wait,50)};wait()})`);
    await evaluate(`document.querySelector('nav button[data-screen="sceneStudio"]').click(); true`);
    await evaluate(`new Promise((resolve,reject)=>{const started=Date.now();const wait=()=>{const s=document.querySelector('#scene-project');if(s){resolve(true);return;}if(Date.now()-started>8000){reject(new Error('Scene Studio did not mount: '+document.querySelector('#screen').innerText));return;}setTimeout(wait,50)};wait()})`);
    await evaluate(`(()=>{const s=document.querySelector('#scene-project');s.value=${JSON.stringify(project.id)};s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    await delay(150);
    await evaluate(`document.querySelector('[data-add="rect"]').click();document.querySelector('[data-add="circle"]').click();document.querySelector('[data-add="triangle"]').click();true`);
    const canvasRect = await evaluate(`(()=>{const r=document.querySelector('#scene-canvas').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
    const px = x => canvasRect.x + x * canvasRect.w / 900;
    const py = y => canvasRect.y + y * canvasRect.h / 560;
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: px(230), y: py(185), button: 'left', clickCount: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px(300), y: py(280), button: 'left', buttons: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px(300), y: py(280), button: 'left' });
    await evaluate(`document.querySelector('#layer-back').click();true`);
    await evaluate(`document.querySelector('#scene-undo').click();document.querySelector('#scene-save').click();true`);
    await delay(250);
    let savedList = await (await fetch(base + '/api/v1/scenes?projectId=' + encodeURIComponent(project.id))).json();
    assert.equal(savedList.items.length, 1, 'scene saved to isolated database');
    assert.equal(savedList.items[0].revision, 1, 'new scene starts at revision one');
    let savedData = await (await fetch(base + '/api/v1/scenes/' + encodeURIComponent(savedList.items[0].id) + '?projectId=' + encodeURIComponent(project.id))).json();
    assert.deepEqual(savedData.scene.scene.objects.map(item => item.type), ['rect', 'circle', 'triangle'], 'Undo restored the previous layer order before save');

    await evaluate(`document.querySelector('#scene-redo').click();document.querySelector('#scene-save').click();true`);
    await delay(250);
    savedList = await (await fetch(base + '/api/v1/scenes?projectId=' + encodeURIComponent(project.id))).json();
    savedData = await (await fetch(base + '/api/v1/scenes/' + encodeURIComponent(savedList.items[0].id) + '?projectId=' + encodeURIComponent(project.id))).json();
    assert.equal(savedData.scene.scene.objects.length, 3);
    assert.deepEqual(savedData.scene.scene.objects.map(item => item.type), ['triangle', 'rect', 'circle'], 'Redo reapplied the layer order and persisted it');
    assert.equal(savedData.scene.revision, 2, 'second editor save advances the durable revision');
    const initialHistory = await (await fetch(base + '/api/v1/scenes/' + encodeURIComponent(savedList.items[0].id) + '/transactions?projectId=' + encodeURIComponent(project.id))).json();
    assert.equal(initialHistory.items.length, 2, 'both scene saves are recorded in the durable transaction journal');
    assert.ok(savedData.scene.scene.objects[0].x > 198 && savedData.scene.scene.objects[0].y > 156, 'pointer drag changed and persisted the triangle position');
    await evaluate(`document.querySelector('#scene-list').value=${JSON.stringify(savedList.items[0].id)};document.querySelector('#scene-load').click();true`);
    await delay(200);
    await evaluate(`document.querySelector('#group-create').click();document.querySelector('#scene-save').click();true`);
    await delay(250);
    savedData = await (await fetch(base + '/api/v1/scenes/' + encodeURIComponent(savedList.items[0].id) + '?projectId=' + encodeURIComponent(project.id))).json();
    assert.equal(savedData.scene.scene.version, 3, 'legacy scene was normalized to hierarchy v3 on editor load');
    assert.equal(savedData.scene.scene.groups.length, 1, 'group persisted');
    assert.equal(savedData.scene.scene.objects.filter(item => item.groupId === savedData.scene.scene.groups[0].id).length, 3, 'all scene objects assigned to group');
    const groupControlState = await evaluate(`document.querySelector('#group-select').value + '|' + document.querySelector('#group-visibility').textContent`);
    assert.match(groupControlState, /^group-/);
    assert.match(groupControlState, /\|Hide group$/, 'group selector should point to a visible group');
    await evaluate(`document.querySelector('#group-visibility').click();true`);
    assert.equal(await evaluate(`document.querySelector('#group-visibility').textContent`), 'Show group', 'visibility toggle updated editor state');
    await evaluate(`window.__oldFetch=window.fetch;window.__lastScenePut=null;window.fetch=async (url,options={})=>{if(String(url).includes('/api/v1/scenes/')&&options.body)window.__lastScenePut=JSON.parse(options.body);return window.__oldFetch(url,options)};document.querySelector('#scene-save').click();true`);
    await evaluate(`new Promise((resolve,reject)=>{const start=Date.now();const poll=()=>{const m=document.querySelector('#scene-message')?.textContent||'';if(m.startsWith('Saved'))resolve(true);else if(Date.now()-start>5000)reject(new Error('Scene group save failed: '+m));else setTimeout(poll,50)};poll()})`);
    assert.equal(await evaluate(`window.__lastScenePut.scene.groups[0].visible`), false, 'save request carried hidden group state');
    savedData = await (await fetch(base + '/api/v1/scenes/' + encodeURIComponent(savedList.items[0].id) + '?projectId=' + encodeURIComponent(project.id))).json();
    assert.equal(savedData.scene.scene.groups[0].visible, false, 'group visibility persisted');
    await evaluate(`document.querySelector('#group-visibility').click();document.querySelector('#group-lock').click();document.querySelector('#scene-save').click();true`);
    await delay(200);
    savedData = await (await fetch(base + '/api/v1/scenes/' + encodeURIComponent(savedList.items[0].id) + '?projectId=' + encodeURIComponent(project.id))).json();
    assert.equal(savedData.scene.scene.groups[0].visible, true);
    assert.equal(savedData.scene.scene.groups[0].locked, true, 'group lock persisted');
    await evaluate(`document.querySelector('#group-lock').click();document.querySelector('#scene-save').click();true`);
    await delay(250);
    savedData = await (await fetch(base + '/api/v1/scenes/' + encodeURIComponent(savedList.items[0].id) + '?projectId=' + encodeURIComponent(project.id))).json();
    assert.equal(savedData.scene.scene.groups[0].locked, false, 'group can be unlocked');
    assert.equal(await evaluate(`document.querySelector('#scene-object-count').textContent`), '3 objects');

    const beforeGroupMove = savedData.scene.scene.objects.map(item => ({id:item.id,x:item.x,y:item.y}));
    const triangle = savedData.scene.scene.objects.find(item => item.type === 'triangle');
    await cdp('Input.dispatchMouseEvent', { type:'mousePressed', x:px(triangle.x+45), y:py(triangle.y+35), button:'left', clickCount:1 });
    await cdp('Input.dispatchMouseEvent', { type:'mouseMoved', x:px(triangle.x+75), y:py(triangle.y+55), button:'left', buttons:1 });
    await cdp('Input.dispatchMouseEvent', { type:'mouseReleased', x:px(triangle.x+75), y:py(triangle.y+55), button:'left' });
    await evaluate(`document.querySelector('#scene-save').click();true`);
    await delay(250);
    const afterGroupMove = await (await fetch(base + '/api/v1/scenes/' + encodeURIComponent(savedList.items[0].id) + '?projectId=' + encodeURIComponent(project.id))).json();
    for (const before of beforeGroupMove) {
      const after = afterGroupMove.scene.scene.objects.find(item => item.id === before.id);
      assert.ok(Math.abs((after.x - before.x) - 30) < 0.01, 'group member X offset preserved');
      assert.ok(Math.abs((after.y - before.y) - 20) < 0.01, 'group member Y offset preserved');
    }
    savedData = afterGroupMove;
    const movedTriangle = afterGroupMove.scene.scene.objects.find(item => item.type === 'triangle');
    await evaluate(`document.querySelector('#camera-zoom-in').click();true`);
    assert.match(await evaluate(`document.querySelector('#camera-status').textContent`), /120%/);
    await evaluate(`document.querySelector('#camera-pan-toggle').click();true`);
    const panStart = { x: canvasRect.x + 780 * canvasRect.w / 900, y: canvasRect.y + 500 * canvasRect.h / 560 };
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: panStart.x, y: panStart.y }] });
    await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: panStart.x + 40, y: panStart.y + 20 }] });
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await evaluate(`document.querySelector('#camera-pan-toggle').click();true`);
    const zoomPx = x => canvasRect.x + (x * 1.2 - 90 + 40) * canvasRect.w / 900;
    const zoomPy = y => canvasRect.y + (y * 1.2 - 56 + 20) * canvasRect.h / 560;
    await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: zoomPx(movedTriangle.x + 40), y: zoomPy(movedTriangle.y + 30) }] });
    await cdp('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: zoomPx(movedTriangle.x + 80), y: zoomPy(movedTriangle.y + 60) }] });
    await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await delay(100);
    const touchMovedX = Number(await evaluate(`document.querySelector('#scene-properties input[type="number"]').value`));
    assert.ok(touchMovedX >= movedTriangle.x + 35, 'touch pointer drag moved the triangle in the emulated mobile input path');
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
    const originalX = Number(await evaluate(`document.querySelector('#scene-properties input[type="number"]').value`));
    await evaluate(`(()=>{const i=document.querySelector('#scene-properties input[type="number"]');i.value=String(Number(i.value)+20);i.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    assert.equal(Number(await evaluate(`document.querySelector('#scene-properties input[type="number"]').value`)), originalX + 20, 'property edit applied');
    await evaluate(`document.querySelector('#scene-undo').click();true`);
    assert.equal(Number(await evaluate(`document.querySelector('#scene-properties input[type="number"]').value`)), originalX, 'Undo restored the prior property value');

    await evaluate(`document.querySelector('#scene-delete').click();true`);
    assert.equal(await evaluate(`document.querySelector('#scene-object-count').textContent`), '2 objects', 'delete removed selected object');
    await evaluate(`document.querySelector('#scene-undo').click();true`);
    assert.equal(await evaluate(`document.querySelector('#scene-object-count').textContent`), '3 objects', 'Undo restored deleted object');

    await cdp('Page.navigate', { url: base + '/scene/?projectId=' + encodeURIComponent(project.id) + '&sceneId=' + encodeURIComponent(savedList.items[0].id) });
    await delay(400);
    await evaluate(`new Promise((resolve,reject)=>{const start=Date.now();const poll=()=>{const s=document.querySelector('#status');if(s?.textContent.includes('Runtime ready'))resolve(true);else if(Date.now()-start>5000)reject(new Error('Scene Runtime failed: '+(s?.textContent||'no status')));else setTimeout(poll,50)};poll()})`);
    await evaluate(`document.querySelector('#zoom-in').click();true`);
    assert.equal(await evaluate(`document.querySelector('#zoom-level').textContent`), '120%', 'Scene Runtime zoom control uses the shared camera');
    await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 450, y: 280, deltaX: 0, deltaY: -120 });
    assert.equal(await evaluate(`document.querySelector('#zoom-level').textContent`), '132%', 'Scene Runtime wheel zoom updates camera');

    t.diagnostic('Browser test used a temporary SQLite database and temporary workspace; no live user data was changed.');
  } finally {
    try { socket?.close(); } catch {}
    try { browser?.kill(); } catch {}
    if (browser && browser.exitCode === null) await Promise.race([new Promise(resolve => browser.once('exit', resolve)), delay(3000)]);
    await app.close();
    await delay(500);
    for (let attempt = 0; attempt < 5; attempt++) { try { await rm(temp, { recursive: true, force: true }); break; } catch (error) { if (attempt === 4) throw error; await delay(500); } }
  }
});
