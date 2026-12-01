import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, readFile, symlink, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { KritaEngineAdapter } from '../Platform/Engines/krita-engine-adapter.mjs';
import { createPng, splitPngIdatWithAncillaryChunk, insertPngChunkBeforeIdat, insertEmptyIdatChunk, setPngColorType } from './helpers/png-fixture.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-krita-adapter-'));
  const project = path.join(root, 'workspace', 'Demo');
  await mkdir(project, { recursive: true });
  await writeFile(path.join(project, 'sprite.kra'), 'fixture krita document');
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, workspaceRoot: path.join(root, 'workspace'), project };
}

function registry(installed = true) {
  return {
    async get() { return { id: 'krita', executableFound: installed, version: '5.x' }; },
    async resolveExecutable() { return installed ? { path: 'C:/tools/krita.exe' } : null; },
  };
}

function pngHeader() { return createPng(64, 64); }

test('Krita adapter blocks when the local runtime is missing', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new KritaEngineAdapter({ workspaceRoot, registry: registry(false) });
  const result = await adapter.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'Textures/sprite.png' });
  assert.equal(result.blocked, true);
  assert.equal(result.error, 'KRITA_NOT_INSTALLED');
  await assert.rejects(() => access(path.join(project, 'Textures')));
});

test('Krita export uses documented CLI arguments and validates the output signature', async t => {
  const { workspaceRoot, project } = await fixture(t);
  let invocation;
  const adapter = new KritaEngineAdapter({ workspaceRoot, registry: registry(), execute: async (executable, args, options) => {
    invocation = { executable, args, options };
    await writeFile(args[3], pngHeader());
    return { stdout: 'Export complete' };
  } });
  const result = await adapter.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'Textures/sprite.png' });
  assert.equal(result.passed, true);
  assert.equal(result.format, 'png');
  assert.deepEqual(result.rasterValidation, { width: 64, height: 64, chunkCount: 3 });
  assert.equal(invocation.executable, 'C:/tools/krita.exe');
  assert.equal(invocation.args[0], path.join(project, 'sprite.kra'));
  assert.equal(invocation.args[1], '--export');
  assert.equal(invocation.args[2], '--export-filename');
  assert.equal(path.dirname(path.relative(project, invocation.args[3])), 'Textures');
  assert.match(path.basename(invocation.args[3]), /^\.sprite\.[0-9a-f-]{36}\.png$/);
  assert.equal(await readFile(path.join(project, 'Textures', 'sprite.png')).then(bytes => bytes.length), pngHeader().length);
  assert.equal(invocation.options.cwd, project);
});

test('Krita adapter refuses to overwrite existing art assets', async t => {
  const { workspaceRoot, project } = await fixture(t);
  await mkdir(path.join(project, 'Textures'));
  await writeFile(path.join(project, 'Textures', 'sprite.png'), 'owned image');
  let executed = false;
  const adapter = new KritaEngineAdapter({ workspaceRoot, registry: registry(), execute: async () => { executed = true; return {}; } });
  await assert.rejects(() => adapter.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'Textures/sprite.png' }), /refusing to overwrite/);
  assert.equal(executed, false);
  assert.equal(await readFile(path.join(project, 'Textures', 'sprite.png'), 'utf8'), 'owned image');
});

test('Krita adapter rejects traversal, unsupported formats and projects outside workspace', async t => {
  const { root, workspaceRoot, project } = await fixture(t);
  const outside = path.join(root, 'outside');
  await mkdir(outside);
  const adapter = new KritaEngineAdapter({ workspaceRoot, registry: registry() });
  await assert.rejects(() => adapter.exportImage({ projectDirectory: project, inputPath: '../sprite.kra', outputPath: 'sprite.png' }), /safe project-relative/);
  await assert.rejects(() => adapter.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'sprite.exe' }), /safe project-relative/);
  await assert.rejects(() => adapter.exportImage({ projectDirectory: outside, inputPath: 'sprite.kra', outputPath: 'sprite.png' }), /outside its allowed root/);
});

test('Krita adapter reports missing output, bad signatures and process errors', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const noOutput = new KritaEngineAdapter({ workspaceRoot, registry: registry(), execute: async () => ({ stdout: 'done' }) });
  const missing = await noOutput.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'missing.png' });
  assert.equal(missing.error, 'KRITA_OUTPUT_MISSING');
  const wrongFormat = new KritaEngineAdapter({ workspaceRoot, registry: registry(), execute: async (_exe, args) => { await writeFile(args[3], Buffer.alloc(32, 1)); return {}; } });
  const invalid = await wrongFormat.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'bad.png' });
  assert.equal(invalid.error, 'KRITA_OUTPUT_FORMAT_MISMATCH');
  const failed = new KritaEngineAdapter({ workspaceRoot, registry: registry(), execute: async () => { throw new Error('Krita crashed'); } });
  const result = await failed.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'failed.png' });
  assert.equal(result.error, 'KRITA_EXPORT_FAILED');
});

test('Krita adapter rejects output junctions before creating anything outside the project', async t => {
  const { root, workspaceRoot, project } = await fixture(t);
  const outside = path.join(root, 'outside');
  await mkdir(outside);
  await symlink(outside, path.join(project, 'redirect'), 'junction');
  const adapter = new KritaEngineAdapter({ workspaceRoot, registry: registry() });
  await assert.rejects(() => adapter.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'redirect/created/sprite.png' }), /symbolic link/);
  await assert.rejects(() => access(path.join(outside, 'created')));
});

test('Krita adapter publishes raster output atomically without replacing a concurrent file', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const destination = path.join(project, 'Textures', 'sprite.png');
  const adapter = new KritaEngineAdapter({
    workspaceRoot, registry: registry(),
    execute: async (_exe, args) => {
      await writeFile(args[3], pngHeader());
      await writeFile(destination, 'concurrent owner');
      return {};
    },
  });
  const result = await adapter.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'Textures/sprite.png' });
  assert.equal(result.error, 'KRITA_OUTPUT_CONFLICT');
  assert.equal(await readFile(destination, 'utf8'), 'concurrent owner');
  const names = await (await import('node:fs/promises')).readdir(path.dirname(destination));
  assert.deepEqual(names, ['sprite.png']);
});

test('Krita adapter rejects zero-dimension PNGs even when the signature is present', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const zeroDimension = pngHeader();
  zeroDimension.writeUInt32BE(0, 16);
  const adapter = new KritaEngineAdapter({
    workspaceRoot, registry: registry(),
    execute: async (_exe, args) => { await writeFile(args[3], zeroDimension); return {}; },
  });
  const result = await adapter.exportImage({ projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'Textures/zero.png' });
  assert.equal(result.passed, false);
  assert.equal(result.error, 'KRITA_OUTPUT_FORMAT_MISMATCH');
  await assert.rejects(() => access(path.join(project, 'Textures', 'zero.png')));
});


test('Krita rejects truncated PNG files and PNG chunks with invalid CRCs', async t => {
  const { workspaceRoot, project } = await fixture(t);
  for (const [name, bytes] of [
    ['truncated', pngHeader().subarray(0, 24)],
    ['bad-crc', (() => { const value = pngHeader(); value[value.length - 5] ^= 0xff; return value; })()],
  ]) {
    const adapter = new KritaEngineAdapter({
      workspaceRoot, registry: registry(),
      execute: async (_exe, args) => { await writeFile(args[3], bytes); return {}; },
    });
    const result = await adapter.exportImage({
      projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'Textures/' + name + '.png',
    });
    assert.equal(result.passed, false);
    assert.equal(result.error, 'KRITA_OUTPUT_FORMAT_MISMATCH');
    await assert.rejects(() => access(path.join(project, 'Textures', name + '.png')));
  }
});


test('Krita rejects non-contiguous IDAT, unknown critical chunks, malformed IEND and trailing bytes', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const valid = pngHeader();
  const iend = valid.indexOf(Buffer.from('IEND'));
  const malformedIend = Buffer.from(valid);
  malformedIend.writeUInt32BE(1, iend - 4);
  const cases = [
    ['split-idat', splitPngIdatWithAncillaryChunk(valid)],
    ['unknown-critical', insertPngChunkBeforeIdat(valid, 'ABCD', Buffer.from([1]))],
    ['malformed-iend', malformedIend],
    ['trailing-data', Buffer.concat([valid, Buffer.from([0])])],
  ];
  for (const [name, bytes] of cases) {
    const adapter = new KritaEngineAdapter({
      workspaceRoot, registry: registry(),
      execute: async (_exe, args) => { await writeFile(args[3], bytes); return {}; },
    });
    const result = await adapter.exportImage({
      projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'Textures/' + name + '.png',
    });
    assert.equal(result.passed, false, name);
    assert.equal(result.error, 'KRITA_OUTPUT_FORMAT_MISMATCH', name);
    await assert.rejects(() => access(path.join(project, 'Textures', name + '.png')));
  }
});


test('Krita accepts valid zero-length IDAT chunks between consecutive image-data chunks', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const bytes = insertEmptyIdatChunk(pngHeader());
  const adapter = new KritaEngineAdapter({
    workspaceRoot, registry: registry(),
    execute: async (_exe, args) => { await writeFile(args[3], bytes); return {}; },
  });
  const result = await adapter.exportImage({
    projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'Textures/empty-idat.png',
  });
  assert.equal(result.passed, true);
  assert.equal(result.rasterValidation.chunkCount, 5);
});


test('Krita enforces PNG palette requirements and permits optional truecolor palettes', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const base = pngHeader();
  const indexedWithPalette = insertPngChunkBeforeIdat(
    setPngColorType(base, 3, 8), 'PLTE', Buffer.from([255, 0, 0]),
  );
  const indexedWithoutPalette = setPngColorType(base, 3, 8);
  const grayscaleWithPalette = insertPngChunkBeforeIdat(
    setPngColorType(base, 0, 8), 'PLTE', Buffer.from([255, 0, 0]),
  );
  const truecolorWithPalette = insertPngChunkBeforeIdat(
    setPngColorType(base, 2, 8), 'PLTE', Buffer.from([255, 0, 0]),
  );
  const cases = [
    ['indexed-valid', indexedWithPalette, true],
    ['indexed-missing-palette', indexedWithoutPalette, false],
    ['grayscale-forbidden-palette', grayscaleWithPalette, false],
    ['truecolor-optional-palette', truecolorWithPalette, true],
  ];

  for (const [name, bytes, expected] of cases) {
    const adapter = new KritaEngineAdapter({
      workspaceRoot, registry: registry(),
      execute: async (_exe, args) => { await writeFile(args[3], bytes); return {}; },
    });
    const result = await adapter.exportImage({
      projectDirectory: project, inputPath: 'sprite.kra', outputPath: 'Textures/' + name + '.png',
    });
    assert.equal(result.passed, expected, name);
    if (!expected) {
      assert.equal(result.error, 'KRITA_OUTPUT_FORMAT_MISMATCH', name);
      await assert.rejects(() => access(path.join(project, 'Textures', name + '.png')));
    }
  }
});
