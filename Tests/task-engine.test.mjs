import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseConnection } from '../Platform/Database/connection.mjs';
import { TaskRepository, AgentRunRepository } from '../Platform/Database/repositories/domain-repositories.mjs';
import { TaskExecutionEngine } from '../Platform/Engines/task-execution-engine.mjs';

test('task engine executes only registered handlers and persists lifecycle', async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),'astra-task-engine-'));
  const db=new DatabaseConnection(path.join(root,'db.sqlite'));
  try {
    const migrations=await db.migrate();
    assert.equal(migrations.length,10);
    assert.equal((await db.migrate()).length,10);
    const tasks=new TaskRepository(db.db);
    const runs=new AgentRunRepository(db.db);
    const engine=new TaskExecutionEngine({tasks,agentRuns:runs});
    engine.register('unit-check',async({task})=>({echo:task.input.value}));
    const task=tasks.create({title:'Run check',taskType:'unit-check',input:{value:42}});
    const result=await engine.execute(task.id);
    assert.equal(result.status,'completed');
    assert.equal(result.result.echo,42);
    assert.equal(tasks.getById(task.id).status,'completed');
    assert.equal(runs.list(task.id)[0].status,'completed');
    await assert.rejects(engine.execute(task.id),{status:409});
  } finally {db.close();await rm(root,{recursive:true,force:true});}
});

test('global plugin uniqueness is enforced despite nullable project id', async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'astra-plugin-'));
 const db=new DatabaseConnection(path.join(root,'db.sqlite'));
 try{
  await db.migrate();
  db.db.prepare("INSERT INTO plugins(id,project_id,plugin_key) VALUES('1',NULL,'Global.One')").run();
  assert.throws(()=>db.db.prepare("INSERT INTO plugins(id,project_id,plugin_key) VALUES('2',NULL,'Global.One')").run());
 }finally{db.close();await rm(root,{recursive:true,force:true});}
});

test('concurrent execution claims a task exactly once', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-task-race-'));
  const db = new DatabaseConnection(path.join(root, 'db.sqlite'));
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await db.migrate();
    const tasks = new TaskRepository(db.db);
    const runs = new AgentRunRepository(db.db);
    const engine = new TaskExecutionEngine({ tasks, agentRuns: runs });
    let calls = 0;
    engine.register('slow-check', async () => { calls += 1; await gate; return { ok: true }; });
    const task = tasks.create({ title: 'Race test', taskType: 'slow-check' });
    const first = engine.execute(task.id);
    await new Promise(resolve => setImmediate(resolve));
    await assert.rejects(engine.execute(task.id), { status: 409 });
    release();
    const result = await first;
    assert.equal(result.status, 'completed');
    assert.equal(calls, 1);
    assert.equal(runs.list(task.id).length, 1);
    assert.equal(tasks.getById(task.id).status, 'completed');
    assert.equal(runs.list(task.id)[0].status, 'completed');
  } finally { release?.(); db.close(); await rm(root, { recursive: true, force: true }); }
});

test('task and agent run transitions reject invalid terminal changes', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-task-state-'));
  const db = new DatabaseConnection(path.join(root, 'db.sqlite'));
  try {
    await db.migrate();
    const tasks = new TaskRepository(db.db);
    const runs = new AgentRunRepository(db.db);
    const task = tasks.create({ title: 'State test', taskType: 'state-check' });
    assert.equal(tasks.updateStatus(task.id, 'completed'), null);
    assert.equal(tasks.updateStatus(task.id, 'running')?.status, 'running');
    assert.equal(tasks.updateStatus(task.id, 'failed')?.status, 'failed');
    assert.equal(tasks.updateStatus(task.id, 'completed'), null);
    const run = runs.create({ taskId: task.id, agentType: 'test' });
    assert.equal(runs.updateStatus(run.id, 'completed'), null);
    assert.equal(runs.updateStatus(run.id, 'running')?.status, 'running');
    assert.equal(runs.updateStatus(run.id, 'completed')?.status, 'completed');
    assert.equal(runs.updateStatus(run.id, 'failed'), null);
  } finally { db.close(); await rm(root, { recursive: true, force: true }); }
});
