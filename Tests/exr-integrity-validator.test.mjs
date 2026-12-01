import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { validateExrFile } from '../Platform/Engines/exr-integrity-validator.mjs';

function cstr(value) {
  return Buffer.from(value + '\0', 'ascii');
}

function int32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeInt32LE(value);
  return buffer;
}

function float32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeFloatLE(value);
  return buffer;
}

function attribute(name, type, value) {
  const size = Buffer.alloc(4);
  size.writeUInt32LE(value.length);
  return Buffer.concat([cstr(name), cstr(type), size, value]);
}

function makeExr(options = {}) {
  const {
    minX = 0, minY = 0, maxX = 0, maxY = 0,
    displayMinX = minX, displayMinY = minY, displayMaxX = maxX, displayMaxY = maxY,
    pixelType = 1, xSampling = 1, ySampling = 1, compression = 0,
    lineOrder = 0, chunkY = minY, chunkBytes = Buffer.from([0, 0]),
    declaredChunkBytes = chunkBytes.length, duplicateChannel = false, reservedFlag = false,
    magic = Buffer.from([0x76, 0x2f, 0x31, 0x01]),
  } = options;

  const channel = Buffer.concat([
    cstr('R'), int32(pixelType), Buffer.from([0, reservedFlag ? 1 : 0, 0, 0]),
    int32(xSampling), int32(ySampling),
  ]);
  const channels = Buffer.concat(duplicateChannel ? [channel, channel, Buffer.from([0])] : [channel, Buffer.from([0])]);
  const attrs = [
    attribute('channels', 'chlist', channels),
    attribute('compression', 'compression', Buffer.from([compression])),
    attribute('dataWindow', 'box2i', Buffer.concat([int32(minX), int32(minY), int32(maxX), int32(maxY)])),
    attribute('displayWindow', 'box2i', Buffer.concat([int32(displayMinX), int32(displayMinY), int32(displayMaxX), int32(displayMaxY)])),
    attribute('lineOrder', 'lineOrder', Buffer.from([lineOrder])),
    attribute('pixelAspectRatio', 'float', float32(1)),
    attribute('screenWindowCenter', 'v2f', Buffer.concat([float32(0), float32(0)])),
    attribute('screenWindowWidth', 'float', float32(1)),
  ];
  const header = Buffer.concat([magic, Buffer.from([2, 0, 0, 0]), ...attrs, Buffer.from([0])]);
  const offsetTable = Buffer.alloc(8);
  const chunkOffset = header.length + offsetTable.length;
  offsetTable.writeBigUInt64LE(BigInt(chunkOffset));
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeInt32LE(chunkY, 0);
  chunkHeader.writeUInt32LE(declaredChunkBytes, 4);
  return Buffer.concat([header, offsetTable, chunkHeader, chunkBytes]);
}

async function withExr(t, bytes, callback) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'astra-exr-integrity-'));
  const filePath = path.join(root, 'fixture.exr');
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(filePath, bytes);
  return callback(filePath, bytes.length);
}

test('OpenEXR validator accepts a scanline file with a non-zero data window', async t => {
  const bytes = makeExr({ minX: 12, minY: 24, maxX: 12, maxY: 24 });
  await withExr(t, bytes, async (filePath, size) => {
    const result = await validateExrFile(filePath, size);
    assert.deepEqual(result, {
      version: 2, width: 1, height: 1, channelCount: 1, compression: 0, chunkCount: 1,
    });
  });
});

test('OpenEXR validator accepts supported channel pixel types and positive sampling', async t => {
  const bytes = makeExr({ pixelType: 2, xSampling: 2, ySampling: 3 });
  await withExr(t, bytes, async (filePath, size) => {
    const result = await validateExrFile(filePath, size);
    assert.equal(result.channelCount, 1);
  });
});

test('OpenEXR validator rejects invalid magic, channel sampling, compression and chunk rows', async t => {
  const invalidFixtures = [
    makeExr({ magic: Buffer.from('NOPE') }),
    makeExr({ xSampling: 0 }),
    makeExr({ compression: 12 }),
    makeExr({ chunkY: 1 }),
  ];
  for (const [index, bytes] of invalidFixtures.entries()) {
    await withExr(t, bytes, async (filePath, size) => {
      await assert.rejects(validateExrFile(filePath, size), undefined, 'invalid fixture ' + index);
    });
  }
});

test('OpenEXR validator rejects changed file size and truncated chunk payloads', async t => {
  const bytes = makeExr({ declaredChunkBytes: 32 });
  await withExr(t, bytes, async (filePath, size) => {
    await assert.rejects(validateExrFile(filePath, size - 1), /truncated or changed/);
    await assert.rejects(validateExrFile(filePath, size), /truncated/);
  });
});

test('OpenEXR validator rejects malformed data/display windows and excessive dimensions', async t => {
  const invalidDataWindow = makeExr({ minX: 2, maxX: 1 });
  const invalidDisplayWindow = makeExr({ displayMinX: 2, displayMaxX: 1 });
  const excessivePixels = makeExr({ maxX: 16_384, maxY: 16_383 });
  for (const bytes of [invalidDataWindow, invalidDisplayWindow, excessivePixels]) {
    await withExr(t, bytes, async (filePath, size) => {
      await assert.rejects(validateExrFile(filePath, size), /data window or display attributes/);
    });
  }
  const oversized = makeExr({ minY: 0, maxY: 1_000_000 });
  await withExr(t, oversized, async (filePath, size) => {
    await assert.rejects(validateExrFile(filePath, size), /chunk count exceeds/);
  });
});

test('OpenEXR validator rejects duplicate channel names and invalid reserved channel flags', async t => {
  const duplicate = makeExr({ duplicateChannel: true });
  const invalidReserved = makeExr({ reservedFlag: true });
  await withExr(t, duplicate, async (filePath, size) => {
    await assert.rejects(validateExrFile(filePath, size), /duplicate channel name/);
  });
  await withExr(t, invalidReserved, async (filePath, size) => {
    await assert.rejects(validateExrFile(filePath, size), /invalid pixel type, flags, or sampling/);
  });
});
