import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MaterialMakerEngineAdapter } from '../Platform/Engines/material-maker-engine-adapter.mjs';
import { createPng } from './helpers/png-fixture.mjs';
import { createExr } from './helpers/exr-fixture.mjs';
import { validateExrFile } from '../Platform/Engines/exr-integrity-validator.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-material-maker-'));
  const project = path.join(root, 'workspace', 'Demo');
  await mkdir(project, { recursive: true });
  await writeFile(path.join(project, 'stone.ptex'), 'fixture material');
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, workspaceRoot: path.join(root, 'workspace'), project };
}

function registry(installed = true) {
  return {
    async get() { return { id: 'material-maker', executableFound: installed, version: '1.x' }; },
    async resolveExecutable() { return installed ? { path: 'C:/tools/material_maker.exe' } : null; },
  };
}

function pngHeader(width = 64, height = 64) { return createPng(width, height); }

test('Material Maker adapter blocks when local runtime is missing without creating output folders', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new MaterialMakerEngineAdapter({ workspaceRoot, registry: registry(false) });
  const result = await adapter.exportMaterial({ projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/Stone' });
  assert.equal(result.blocked, true);
  assert.equal(result.error, 'MATERIAL_MAKER_NOT_INSTALLED');
  await assert.rejects(() => access(path.join(project, 'Materials')));
});

test('Material Maker uses documented fixed CLI arguments and validates Godot material outputs', async t => {
  const { workspaceRoot, project } = await fixture(t);
  let invocation;
  const adapter = new MaterialMakerEngineAdapter({
    workspaceRoot,
    registry: registry(),
    execute: async (executable, args, options) => {
      invocation = { executable, args, options };
      await writeFile(path.join(args[4], 'stone_albedo.png'), pngHeader());
      await writeFile(path.join(args[4], 'stone_material.tres'), '[gd_resource type="StandardMaterial3D"]\n');
      return { stdout: 'Material export complete' };
    },
  });
  const result = await adapter.exportMaterial({
    projectDirectory: project, inputPath: 'stone.ptex',
    outputDirectory: 'Materials/Stone', target: 'Godot/Godot 4 Standard',
  });
  assert.equal(result.passed, true);
  assert.equal(result.qualityGate, 'PASSED');
  assert.equal(result.fileCount, 2);
  assert.equal(result.imageCount, 1);
  assert.deepEqual(result.files.find(file => file.extension === '.png').validation, { width: 64, height: 64, chunkCount: 3 });
  assert.equal(invocation.executable, 'C:/tools/material_maker.exe');
  assert.deepEqual(invocation.args.slice(0, 4), [
    '--export-material', '--target', 'Godot/Godot 4 Standard', '-o',
  ]);
  assert.match(path.basename(invocation.args[4]), /^\.Stone\.[0-9a-f-]{36}\.stage$/);
  assert.equal(invocation.args[5], path.join(project, 'stone.ptex'));
  assert.equal(invocation.options.cwd, project);
  assert.equal(await readFile(path.join(project, 'Materials', 'Stone', 'stone_material.tres'), 'utf8'), '[gd_resource type="StandardMaterial3D"]\n');
  assert.equal(await readFile(path.join(project, 'Materials', 'Stone', 'stone_albedo.png')).then(bytes => bytes.length), pngHeader().length);
});

test('Material Maker rejects malformed textures and never publishes failed output', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new MaterialMakerEngineAdapter({
    workspaceRoot, registry: registry(),
    execute: async (_executable, args) => {
      await writeFile(path.join(args[4], 'stone_albedo.png'), Buffer.alloc(24));
      await writeFile(path.join(args[4], 'stone_material.tres'), 'resource');
      return { stdout: 'done' };
    },
  });
  await assert.rejects(
    () => adapter.exportMaterial({ projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/Invalid' }),
    /invalid PNG/,
  );
  await assert.rejects(() => access(path.join(project, 'Materials', 'Invalid')));
});

test('Material Maker requires the engine-specific target artifact', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new MaterialMakerEngineAdapter({
    workspaceRoot, registry: registry(),
    execute: async (_executable, args) => {
      await writeFile(path.join(args[4], 'stone_albedo.png'), pngHeader());
      return { stdout: 'done' };
    },
  });
  await assert.rejects(
    () => adapter.exportMaterial({ projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/MissingTarget', target: 'Godot' }),
    /missing the expected \.tres/,
  );
});

test('Material Maker rejects traversal, unsupported targets and symbolic-link inputs', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new MaterialMakerEngineAdapter({ workspaceRoot, registry: registry() });
  await assert.rejects(() => adapter.exportMaterial({ projectDirectory: project, inputPath: '../outside.ptex', outputDirectory: 'Materials/Stone' }), /safe project-relative/);
  await assert.rejects(() => adapter.exportMaterial({ projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: '../outside' }), /safe project-relative/);
  await assert.rejects(() => adapter.exportMaterial({ projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/Stone', target: 'ArbitraryEngine' }), /supported Material Maker export targets/);
  const outside = path.join(workspaceRoot, 'outside');
  await mkdir(outside);
  await writeFile(path.join(outside, 'linked.ptex'), 'outside');
  await symlink(outside, path.join(project, 'linked'), 'junction');
  await assert.rejects(() => adapter.exportMaterial({ projectDirectory: project, inputPath: 'linked/linked.ptex', outputDirectory: 'Materials/Linked' }), /outside its allowed root/);
});

test('Material Maker rejects output junctions before writing outside the project', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const outside = path.join(workspaceRoot, 'outside');
  await mkdir(outside);
  await symlink(outside, path.join(project, 'Linked'), 'junction');
  const adapter = new MaterialMakerEngineAdapter({ workspaceRoot, registry: registry() });
  await assert.rejects(
    () => adapter.exportMaterial({ projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Linked/Stone' }),
    /symbolic link or non-directory/,
  );
  await assert.rejects(() => access(path.join(outside, 'Stone')));
});

test('Material Maker preserves a destination created concurrently during export', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new MaterialMakerEngineAdapter({
    workspaceRoot, registry: registry(),
    execute: async (_executable, args) => {
      await writeFile(path.join(args[4], 'stone_albedo.png'), pngHeader());
      await writeFile(path.join(args[4], 'stone_material.tres'), 'generated');
      await mkdir(path.join(project, 'Materials', 'Stone'), { recursive: true });
      await writeFile(path.join(project, 'Materials', 'Stone', 'user.txt'), 'preserve');
      return { stdout: 'done' };
    },
  });
  const result = await adapter.exportMaterial({ projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/Stone' });
  assert.equal(result.passed, false);
  assert.equal(result.error, 'MATERIAL_MAKER_OUTPUT_CONFLICT');
  assert.equal(await readFile(path.join(project, 'Materials', 'Stone', 'user.txt'), 'utf8'), 'preserve');
  await assert.rejects(() => access(path.join(project, 'Materials', 'Stone', 'stone_material.tres')));
});

test('Material Maker reports process errors without publishing staging output', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new MaterialMakerEngineAdapter({
    workspaceRoot, registry: registry(),
    execute: async () => { throw Object.assign(new Error('timed out'), { killed: true }); },
  });
  const result = await adapter.exportMaterial({ projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/Timeout' });
  assert.equal(result.passed, false);
  assert.equal(result.error, 'MATERIAL_MAKER_PROCESS_TIMEOUT');
  await assert.rejects(() => access(path.join(project, 'Materials', 'Timeout')));
});


test('Material Maker rejects truncated PNGs and invalid PNG chunk CRCs', async t => {
  const { workspaceRoot, project } = await fixture(t);
  for (const [name, bytes] of [
    ['truncated', pngHeader().subarray(0, 24)],
    ['bad-crc', (() => { const value = pngHeader(); value[value.length - 5] ^= 0xff; return value; })()],
  ]) {
    const adapter = new MaterialMakerEngineAdapter({
      workspaceRoot, registry: registry(),
      execute: async (_exe, args) => {
        await writeFile(path.join(args[4], 'texture.png'), bytes);
        await writeFile(path.join(args[4], 'material.tres'), 'resource');
        return {};
      },
    });
    await assert.rejects(
      () => adapter.exportMaterial({
        projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/' + name,
      }),
      /invalid PNG texture/,
    );
    await assert.rejects(() => access(path.join(project, 'Materials', name)));
  }
});


test('Material Maker validates OpenEXR scanline headers, offset tables and chunk bounds', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new MaterialMakerEngineAdapter({
    workspaceRoot, registry: registry(),
    execute: async (_exe, args) => {
      await writeFile(path.join(args[4], 'height.exr'), createExr(2, 2));
      await writeFile(path.join(args[4], 'material.tres'), 'resource');
      return {};
    },
  });
  const result = await adapter.exportMaterial({
    projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/Exr',
  });
  assert.equal(result.passed, true);
  const texture = result.files.find(file => file.extension === '.exr');
  assert.deepEqual(texture.validation, {
    version: 2, width: 2, height: 2, channelCount: 1, compression: 0, chunkCount: 2,
  });
});

test('Material Maker rejects OpenEXR files with only a magic/version prefix', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const adapter = new MaterialMakerEngineAdapter({
    workspaceRoot, registry: registry(),
    execute: async (_exe, args) => {
      const prefix = Buffer.alloc(8);
      prefix.writeUInt32LE(20000630, 0);
      prefix.writeUInt32LE(2, 4);
      await writeFile(path.join(args[4], 'truncated.exr'), prefix);
      await writeFile(path.join(args[4], 'material.tres'), 'resource');
      return {};
    },
  });
  await assert.rejects(
    () => adapter.exportMaterial({
      projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/BadExr',
    }),
    /invalid EXR texture/,
  );
  await assert.rejects(() => access(path.join(project, 'Materials', 'BadExr')));
});


function exrHeaderEnd(bytes) {
  let offset = 8;
  const cstring = () => {
    const end = bytes.indexOf(0, offset);
    if (end < 0) throw new Error('bad EXR fixture');
    const value = bytes.toString('ascii', offset, end);
    offset = end + 1;
    return value;
  };
  while (true) {
    const name = cstring();
    if (!name) return offset;
    cstring();
    const size = bytes.readUInt32LE(offset);
    offset += 4 + size;
  }
}

function withoutExrAttribute(bytes, target) {
  let offset = 8;
  const parts = [bytes.subarray(0, 8)];
  const cstring = () => {
    const end = bytes.indexOf(0, offset);
    if (end < 0) throw new Error('bad EXR fixture');
    const value = bytes.toString('ascii', offset, end);
    offset = end + 1;
    return value;
  };
  while (true) {
    const start = offset;
    const name = cstring();
    if (!name) {
      parts.push(bytes.subarray(start));
      return Buffer.concat(parts);
    }
    cstring();
    const size = bytes.readUInt32LE(offset);
    offset += 4 + size;
    if (name !== target) parts.push(bytes.subarray(start, offset));
  }
}

test('Material Maker rejects malformed OpenEXR offset tables, missing attributes, unsupported flags and truncated chunks', async t => {
  const { workspaceRoot, project } = await fixture(t);
  const valid = createExr(2, 2);
  const headerEnd = exrHeaderEnd(valid);
  const tableStart = headerEnd;
  const badOffset = Buffer.from(valid);
  badOffset.writeBigUInt64LE(BigInt(valid.length + 4096), tableStart);

  const duplicateOffset = Buffer.from(valid);
  duplicateOffset.writeBigUInt64LE(duplicateOffset.readBigUInt64LE(tableStart), tableStart + 8);

  const overlappingChunks = Buffer.from(valid);
  const firstChunkOffset = Number(overlappingChunks.readBigUInt64LE(tableStart));
  overlappingChunks.writeUInt32LE(20, firstChunkOffset + 4);

  const missingCompression = withoutExrAttribute(valid, 'compression');

  const unsupportedFlags = Buffer.from(valid);
  unsupportedFlags.writeUInt32LE(0x202, 4); // Version 2 + tiled flag.

  const randomScanlineOrder = Buffer.from(valid);
  const lineOrderName = Buffer.concat([Buffer.from('lineOrder'), Buffer.from([0]), Buffer.from('lineOrder'), Buffer.from([0])]);
  const lineOrderAttribute = randomScanlineOrder.indexOf(lineOrderName);
  assert.notEqual(lineOrderAttribute, -1);
  const lineOrderValue = lineOrderAttribute + lineOrderName.length + 4;
  randomScanlineOrder[lineOrderValue] = 2; // RANDOM_Y is not valid for scanline files.

  const truncatedChunk = valid.subarray(0, valid.length - 1);
  const cases = [
    ['offset-out-of-bounds', badOffset],
    ['duplicate-chunk-offset', duplicateOffset],
    ['overlapping-chunk-ranges', overlappingChunks],
    ['missing-required-attribute', missingCompression],
    ['unsupported-tiled-flag', unsupportedFlags],
    ['random-y-scanline-order', randomScanlineOrder],
    ['truncated-chunk-payload', truncatedChunk],
  ];

  for (const [name, bytes] of cases) {
    const adapter = new MaterialMakerEngineAdapter({
      workspaceRoot, registry: registry(),
      execute: async (_exe, args) => {
        await writeFile(path.join(args[4], 'bad.exr'), bytes);
        await writeFile(path.join(args[4], 'material.tres'), 'resource');
        return {};
      },
    });
    await assert.rejects(
      () => adapter.exportMaterial({
        projectDirectory: project, inputPath: 'stone.ptex', outputDirectory: 'Materials/EXR-' + name,
      }),
      /invalid EXR texture/,
      name,
    );
    await assert.rejects(() => access(path.join(project, 'Materials', 'EXR-' + name)));
  }
});


test('OpenEXR scanline chunk counts follow each supported compression block size', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-exr-compression-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const linesPerChunk = new Map([
    [0, 1], [1, 1], [2, 1], [3, 16], [4, 32],
    [5, 16], [6, 32], [7, 32], [8, 32], [9, 256], [10, 256], [11, 32],
  ]);

  for (const [compression, lines] of linesPerChunk) {
    const bytes = createExr(2, lines + 1, compression);
    const filePath = path.join(root, `compression-${compression}.exr`);
    await writeFile(filePath, bytes);
    const result = await validateExrFile(filePath, bytes.length);
    assert.equal(result.compression, compression);
    assert.equal(result.chunkCount, 2, `compression ${compression}`);
  }
});


test('OpenEXR DECREASING_Y stores multi-scanline chunks in reverse physical order while the offset table remains increasing-Y', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-exr-decreasing-y-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bytes = createExr(2, 17, 3, { lineOrder: 1 });
  const filePath = path.join(root, 'decreasing-y.exr');
  await writeFile(filePath, bytes);

  const tableStart = exrHeaderEnd(bytes);
  const offsets = [0, 1].map(index => Number(bytes.readBigUInt64LE(tableStart + index * 8)));
  assert.ok(offsets[0] > offsets[1]);

  const chunkYs = offsets.map(offset => bytes.readInt32LE(offset));
  assert.deepEqual(chunkYs, [0, 16]);

  const result = await validateExrFile(filePath, bytes.length);
  assert.equal(result.height, 17);
  assert.equal(result.compression, 3);
  assert.equal(result.chunkCount, 2);
});
