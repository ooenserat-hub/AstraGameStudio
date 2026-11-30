import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { UnrealEngineDiscovery } from '../Platform/Engines/unreal-discovery.mjs';

test('launches a valid Unreal project through the resolved editor executable', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-launcher-'));
  try {
    const installPath = path.join(root, 'UE_5.5');
    const editorPath = path.join(installPath, 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe');
    const projectDirectory = path.join(root, 'Project');
    await mkdir(path.dirname(editorPath), { recursive: true });
    await mkdir(projectDirectory);
    await writeFile(editorPath, 'fake editor');
    await writeFile(path.join(projectDirectory, 'Project.uproject'), JSON.stringify({
      FileVersion: 3,
      EngineAssociation: '5.5',
      Modules: [],
      Plugins: [],
    }));

    let spawnCall = null;
    const discovery = new UnrealEngineDiscovery({
      roots: [],
      spawnProcess: (file, args, options) => {
        spawnCall = { file, args, options };
        return { pid: 1234, unref() {} };
      },
    });
    const result = await discovery.launchProject({ installPath, projectDirectory });

    assert.equal(result.launched, true);
    assert.equal(result.pid, 1234);
    assert.equal(spawnCall.file, editorPath);
    assert.deepEqual(spawnCall.args, [path.join(projectDirectory, 'Project.uproject'), '-nosplash']);
    assert.equal(spawnCall.options.detached, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('rejects launching a project without a .uproject file', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-launcher-empty-'));
  try {
    const installPath = path.join(root, 'UE_5.5');
    const editorPath = path.join(installPath, 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe');
    await mkdir(path.dirname(editorPath), { recursive: true });
    await writeFile(editorPath, 'fake editor');
    const projectDirectory = path.join(root, 'Project');
    await mkdir(projectDirectory);

    const discovery = new UnrealEngineDiscovery({ roots: [], spawnProcess: () => { throw new Error('should not launch'); } });
    await assert.rejects(
      discovery.launchProject({ installPath, projectDirectory }),
      { status: 422, message: 'No .uproject file exists in the selected project directory' },
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
