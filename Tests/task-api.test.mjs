import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAstraApi } from '../Platform/Api/server.mjs';

test('task API executes the registered project integrity handler and exposes agent run',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'astra-task-api-'));
 const app=await createAstraApi({databasePath:path.join(root,'db.sqlite'),workspaceRoot:path.join(root,'projects'),port:0});
 const addr=await app.listen();const base=`http://127.0.0.1:${addr.port}/api/v1`;
 const call=(route,method='GET',body)=>fetch(base+route,{method,headers:{'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 try{
  const created=await (await call('/projects','POST',{name:'Integrity API'})).json();
  const task=await (await call('/tasks','POST',{projectId:created.project.id,title:'Check project files',taskType:'project-integrity-check'})).json();
  const result=await call('/tasks/'+task.task.id+'/execute','POST',{});
  assert.equal(result.status,200);
  const payload=await result.json();assert.equal(payload.status,'completed');assert.equal(payload.result.valid,true);
  const runs=await (await call('/agent-runs?taskId='+task.task.id)).json();
  assert.equal(runs.items.length,1);assert.equal(runs.items[0].status,'completed');
 }finally{await app.close();await rm(root,{recursive:true,force:true});}
});
