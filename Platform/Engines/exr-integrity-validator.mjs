import { open } from 'node:fs/promises';

const MAGIC = Buffer.from([0x76, 0x2f, 0x31, 0x01]);
const MAX_HEADER_BYTES = 16 * 1024 * 1024;
const MAX_SCANLINE_CHUNKS = 1_000_000;
const LINES_PER_CHUNK = [1, 1, 1, 16, 32, 16, 32, 32, 32, 256, 256, 32];

async function readExact(handle, length, position) {
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await handle.read(buffer, offset, length - offset, position + offset);
    if (!bytesRead) throw new Error('OpenEXR file ended inside a declared structure');
    offset += bytesRead;
  }
  return buffer;
}

async function readCString(handle, state, fileSize) {
  const bytes = [];
  while (state.offset < fileSize && bytes.length <= 255) {
    const value = (await readExact(handle, 1, state.offset))[0];
    state.offset += 1;
    if (value === 0) return Buffer.from(bytes).toString('ascii');
    if (value < 0x20 || value > 0x7e) throw new Error('OpenEXR header contains a non-ASCII attribute identifier');
    bytes.push(value);
  }
  throw new Error('OpenEXR header contains an unterminated or oversized string');
}

function parseChannels(bytes) {
  let offset = 0;
  let count = 0;
  const names = new Set();
  while (offset < bytes.length) {
    const end = bytes.indexOf(0, offset);
    if (end < 0) throw new Error('OpenEXR channel list has an unterminated channel name');
    if (end === offset) {
      if (offset !== bytes.length - 1) throw new Error('OpenEXR channel list has trailing bytes');
      return count;
    }
    const name = bytes.subarray(offset, end).toString('ascii');
    if (names.has(name)) throw new Error('OpenEXR channel list contains a duplicate channel name');
    names.add(name);
    offset = end + 1;
    if (offset + 16 > bytes.length) throw new Error('OpenEXR channel descriptor is truncated');
    const pixelType = bytes.readInt32LE(offset);
    const pLinear = bytes[offset + 4];
    const reserved = bytes.subarray(offset + 5, offset + 8);
    const xSampling = bytes.readInt32LE(offset + 8);
    const ySampling = bytes.readInt32LE(offset + 12);
    if (![0, 1, 2].includes(pixelType) || pLinear > 1 || reserved.some(value => value !== 0) ||
        xSampling < 1 || ySampling < 1) {
      throw new Error('OpenEXR channel descriptor contains invalid pixel type, flags, or sampling');
    }
    offset += 16;
    count += 1;
  }
  throw new Error('OpenEXR channel list is missing its terminator');
}

export async function validateExrFile(filePath, expectedSize) {
  const handle = await open(filePath, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size !== expectedSize || info.size < 64) throw new Error('OpenEXR file is truncated or changed');
    const prefix = await readExact(handle, 8, 0);
    if (!prefix.subarray(0, 4).equals(MAGIC)) throw new Error('OpenEXR magic is invalid');
    const versionField = prefix.readUInt32LE(4);
    const version = versionField & 0xff;
    const flags = versionField & 0xffffff00;
    if (![1, 2].includes(version) || (flags & 0x1a00) !== 0) {
      throw new Error('OpenEXR version is unsupported or tiled, deep, and multipart outputs are not supported by this scanline validator');
    }

    const state = { offset: 8 };
    const attributes = new Map();
    while (true) {
      if (state.offset - 8 > MAX_HEADER_BYTES) throw new Error('OpenEXR header exceeds its size limit');
      const name = await readCString(handle, state, info.size);
      if (!name) break;
      const type = await readCString(handle, state, info.size);
      if (!type || state.offset + 4 > info.size) throw new Error('OpenEXR attribute header is incomplete');
      const size = (await readExact(handle, 4, state.offset)).readUInt32LE(0);
      state.offset += 4;
      if (size > MAX_HEADER_BYTES || state.offset + size > info.size || attributes.has(name)) {
        throw new Error('OpenEXR attribute is oversized, truncated, or duplicated');
      }
      const value = await readExact(handle, size, state.offset);
      state.offset += size;
      attributes.set(name, { type, value });
    }

    const required = {
      channels: ['chlist'],
      compression: ['compression'],
      dataWindow: ['box2i'],
      displayWindow: ['box2i'],
      lineOrder: ['lineOrder'],
      pixelAspectRatio: ['float'],
      screenWindowCenter: ['v2f'],
      screenWindowWidth: ['float'],
    };
    for (const [name, types] of Object.entries(required)) {
      const attribute = attributes.get(name);
      if (!attribute || !types.includes(attribute.type)) throw new Error('OpenEXR required attribute is missing or has the wrong type: ' + name);
    }

    const channels = parseChannels(attributes.get('channels').value);
    const compressionBytes = attributes.get('compression').value;
    const dataWindow = attributes.get('dataWindow').value;
    const displayWindow = attributes.get('displayWindow').value;
    const lineOrder = attributes.get('lineOrder').value;
    const pixelAspect = attributes.get('pixelAspectRatio').value;
    const screenCenter = attributes.get('screenWindowCenter').value;
    const screenWidth = attributes.get('screenWindowWidth').value;
    if (!channels || compressionBytes.length !== 1 || compressionBytes[0] > 11 ||
        dataWindow.length !== 16 || displayWindow.length !== 16 ||
        lineOrder.length !== 1 || lineOrder[0] > 1 ||
        pixelAspect.length !== 4 || screenCenter.length !== 8 || screenWidth.length !== 4) {
      throw new Error('OpenEXR required attributes contain invalid payload sizes or values');
    }
    const minX = dataWindow.readInt32LE(0);
    const minY = dataWindow.readInt32LE(4);
    const maxX = dataWindow.readInt32LE(8);
    const maxY = dataWindow.readInt32LE(12);
    const displayMinX = displayWindow.readInt32LE(0);
    const displayMinY = displayWindow.readInt32LE(4);
    const displayMaxX = displayWindow.readInt32LE(8);
    const displayMaxY = displayWindow.readInt32LE(12);
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    const displayWidth = displayMaxX - displayMinX + 1;
    const displayHeight = displayMaxY - displayMinY + 1;
    const pixelCount = width * height;
    const aspect = pixelAspect.readFloatLE(0);
    const windowWidth = screenWidth.readFloatLE(0);
    const centerX = screenCenter.readFloatLE(0);
    const centerY = screenCenter.readFloatLE(4);
    if (width < 1 || height < 1 || displayWidth < 1 || displayHeight < 1 ||
        !Number.isSafeInteger(pixelCount) || pixelCount > 268_435_456 ||
        !Number.isFinite(aspect) || aspect <= 0 || !Number.isFinite(windowWidth) || windowWidth <= 0 ||
        !Number.isFinite(centerX) || !Number.isFinite(centerY)) {
      throw new Error('OpenEXR data window or display attributes are invalid or exceed limits');
    }

    const linesPerChunk = LINES_PER_CHUNK[compressionBytes[0]];
    const chunkCount = Math.ceil(height / linesPerChunk);
    if (chunkCount > MAX_SCANLINE_CHUNKS) throw new Error('OpenEXR scanline chunk count exceeds its limit');
    const tableStart = state.offset;
    const tableBytes = chunkCount * 8;
    const tableEnd = tableStart + tableBytes;
    if (!Number.isSafeInteger(tableEnd) || tableEnd + 8 > info.size) throw new Error('OpenEXR scanline offset table is truncated');

    const table = await readExact(handle, tableBytes, tableStart);
    const chunkRanges = [];
    for (let index = 0; index < chunkCount; index += 1) {
      const offset = Number(table.readBigUInt64LE(index * 8));
      if (!Number.isSafeInteger(offset) || offset < tableEnd || offset + 8 > info.size) {
        throw new Error('OpenEXR scanline offset points outside the chunk data region');
      }
      const chunkHeader = await readExact(handle, 8, offset);
      const y = chunkHeader.readInt32LE(0);
      const dataSize = chunkHeader.readUInt32LE(4);
      const expectedY = minY + index * linesPerChunk;
      const lines = Math.min(linesPerChunk, maxY - expectedY + 1);
      const chunkEnd = offset + 8 + dataSize;
      if (y !== expectedY || dataSize === 0 || chunkEnd > info.size || lines < 1) {
        throw new Error('OpenEXR scanline chunk header is invalid or truncated');
      }
      chunkRanges.push({ start: offset, end: chunkEnd });
    }

    chunkRanges.sort((left, right) => left.start - right.start);
    for (let index = 1; index < chunkRanges.length; index += 1) {
      if (chunkRanges[index].start < chunkRanges[index - 1].end) {
        throw new Error('OpenEXR scanline chunks overlap');
      }
    }

    return { version, width, height, channelCount: channels, compression: compressionBytes[0], chunkCount };
  } finally {
    await handle.close();
  }
}
