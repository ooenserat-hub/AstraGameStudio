import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('scene history manager lists verified snapshots, diffs revisions and restores without rewriting history', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-history-manager-'));
  let app;
  try {
    app=await createAstraApi({databasePath:path.join(root,'db.sqlite'),workspaceRoot:path.join(root,'projects'),port:0});
    const address=await app.listen(),base='http://127.0.0.1:'+address.port;
    const call=(route,method='GET',body)=>fetch(base+route,{method,headers:{'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const p=await call('/api/v1/projects','POST',{name:'History Manager'});assert.equal(p.status,201);
    const project=(await p.json()).project;
    const first={version:1,width:640,height:480,background:'#112233',objects:[{id:'a',type:'rect',x:10,y:10,width:20,height:20,color:'#abcdef'}]};
    const c=await call('/api/v1/scenes','POST',{projectId:project.id,name:'Versioned',scene:first});assert.equal(c.status,201);
    const scene=(await c.json()).scene;
    const second={...first,background:'#445566'};
    const u=await call('/api/v1/scenes/'+scene.id,'PUT',{projectId:project.id,name:scene.name,scene:second,expectedRevision:1,transactionId:'hm-update-1'});
    assert.equal(u.status,200);
    const versions=await call('/api/v1/scenes/'+scene.id+'/history/versions?projectId='+project.id);
    assert.equal(versions.status,200);const versionBody=await versions.json();assert.equal(versionBody.valid,true);assert.deepEqual(versionBody.versions.map(v=>v.revision),[2,1]);
    const diff=await call('/api/v1/scenes/'+scene.id+'/history/diff?projectId='+project.id+'&fromRevision=1&toRevision=2');
    assert.equal(diff.status,200);const diffBody=await diff.json();assert.ok(diffBody.changes.some(c=>c.path==='background'&&c.type==='changed'));
    const restored=await call('/api/v1/scenes/'+scene.id+'/history/restore','POST',{projectId:project.id,revision:1,expectedRevision:2,transactionId:'hm-restore-1'});
    assert.equal(restored.status,200);const restoredBody=await restored.json();assert.equal(restoredBody.scene.revision,3);assert.equal(restoredBody.scene.scene.background,'#112233');
    const after=await call('/api/v1/scenes/'+scene.id+'/history/versions?projectId='+project.id);
    assert.equal(after.status,200);assert.deepEqual((await after.json()).versions.map(v=>v.revision),[3,2,1]);
    const replay=await call('/api/v1/scenes/'+scene.id+'/replay?projectId='+project.id);assert.equal(replay.status,200,JSON.stringify(await replay.clone().json()));
    const stale=await call('/api/v1/scenes/'+scene.id+'/history/restore','POST',{projectId:project.id,revision:2,expectedRevision:2,transactionId:'hm-restore-stale'});
    assert.equal(stale.status,409);
    const missing=await call('/api/v1/scenes/'+scene.id+'/history/diff?projectId='+project.id+'&fromRevision=999&toRevision=2');
    assert.equal(missing.status,404);
  } finally {if(app)await app.close();await rm(root,{recursive:true,force:true});}
});
