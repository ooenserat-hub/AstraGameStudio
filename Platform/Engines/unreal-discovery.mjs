import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const DEFAULT_ROOTS = [
  process.env.EPIC_UNREAL_ROOT,
  process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Epic Games') : null,
  process.env['ProgramFiles(x86)'] ? path.join(process.env['ProgramFiles(x86)'], 'Epic Games') : null,
].filter(Boolean);

export class UnrealEngineDiscovery {
  constructor({ roots = DEFAULT_ROOTS, spawnProcess = spawn } = {}) {
    this.roots = roots;
    this.spawnProcess = spawnProcess;
  }

  async discover() {
    const found = [];
    for (const root of this.roots) {
      try {
        const entries = await readdir(root, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory() || !/^UE_\d+(\.\d+)?$/.test(entry.name)) continue;
          const installPath = path.join(root, entry.name);
          const editor = path.join(installPath, 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe');
          try {
            await access(editor);
            found.push({ id: 'unreal-engine', version: entry.name.slice(3), installPath, editorPath: editor, status: 'editor-found' });
          } catch {
            found.push({ id: 'unreal-engine', version: entry.name.slice(3), installPath, editorPath: null, status: 'incomplete-installation' });
          }
        }
      } catch { /* A missing Epic Games directory is a normal discovery result. */ }
    }
    return found.sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
  }

  async validateInstallation(installation) {
    if (!installation?.installPath) throw new TypeError('installPath is required');
    const editor = path.join(installation.installPath, 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe');
    try {
      await access(editor);
      return { valid: true, editorPath: editor, checks: ['editor-executable-present'] };
    } catch {
      return { valid: false, editorPath: editor, checks: ['editor-executable-missing'] };
    }
  }

  async launchProject({ installPath, projectDirectory }) {
    if (!installPath) throw new TypeError('installPath is required');
    if (!projectDirectory) throw new TypeError('projectDirectory is required');

    const validation = await this.validateInstallation({ installPath });
    if (!validation.valid) throw Object.assign(new Error('Unreal Editor executable was not found'), { status: 422 });

    const directory = path.resolve(projectDirectory);
    const entries = await readdir(directory, { withFileTypes: true });
    const projectFile = entries.find(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.uproject'));
    if (!projectFile) throw Object.assign(new Error('No .uproject file exists in the selected project directory'), { status: 422 });

    const projectPath = path.join(directory, projectFile.name);
    const project = JSON.parse(await readFile(projectPath, 'utf8'));
    if (!project || typeof project !== 'object') throw new Error('Invalid .uproject file');

    const child = this.spawnProcess(validation.editorPath, [projectPath, '-nosplash'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref?.();
    return {
      launched: true,
      pid: child.pid ?? null,
      editorPath: validation.editorPath,
      projectPath,
    };
  }
}
