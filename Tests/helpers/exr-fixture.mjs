function attribute(name, type, value) {
  const nameBytes = Buffer.from(name + '\0', 'ascii');
  const typeBytes = Buffer.from(type + '\0', 'ascii');
  const size = Buffer.alloc(4);
  size.writeUInt32LE(value.length, 0);
  return Buffer.concat([nameBytes, typeBytes, size, value]);
}

function box2i(width, height) {
  const value = Buffer.alloc(16);
  value.writeInt32LE(0, 0);
  value.writeInt32LE(0, 4);
  value.writeInt32LE(width - 1, 8);
  value.writeInt32LE(height - 1, 12);
  return value;
}

// Scanline block sizes follow the OpenEXR file-layout specification.
// Payloads are synthetic and test structure, not compression decoding.
const LINES_PER_CHUNK = [1, 1, 1, 16, 32, 16, 32, 32, 32, 256, 256, 32];

export function createExr(width = 1, height = 1, compressionValue = 0, options = {}) {
  if (!Number.isInteger(compressionValue) || compressionValue < 0 || compressionValue > 11) {
    throw new RangeError('Unsupported fixture compression value');
  }
  const lineOrderValue = options.lineOrder ?? 0;
  if (![0, 1].includes(lineOrderValue)) throw new RangeError('Unsupported scanline line order');

  const channels = Buffer.alloc(19);
  channels.write('R\0', 0, 'ascii');
  channels.writeInt32LE(1, 2);
  channels[6] = 0;
  channels.writeInt32LE(1, 10);
  channels.writeInt32LE(1, 14);
  channels[18] = 0;

  const compression = Buffer.from([compressionValue]);
  const lineOrder = Buffer.from([lineOrderValue]);
  const pixelAspect = Buffer.alloc(4);
  pixelAspect.writeFloatLE(1, 0);
  const screenCenter = Buffer.alloc(8);
  screenCenter.writeFloatLE(0, 0);
  screenCenter.writeFloatLE(0, 4);
  const screenWidth = Buffer.alloc(4);
  screenWidth.writeFloatLE(1, 0);

  const header = Buffer.concat([
    attribute('channels', 'chlist', channels),
    attribute('compression', 'compression', compression),
    attribute('dataWindow', 'box2i', box2i(width, height)),
    attribute('displayWindow', 'box2i', box2i(width, height)),
    attribute('lineOrder', 'lineOrder', lineOrder),
    attribute('pixelAspectRatio', 'float', pixelAspect),
    attribute('screenWindowCenter', 'v2f', screenCenter),
    attribute('screenWindowWidth', 'float', screenWidth),
    Buffer.from([0]),
  ]);

  const prefix = Buffer.alloc(8);
  prefix.writeUInt32LE(20000630, 0);
  prefix.writeUInt32LE(2, 4);
  const linesPerChunk = LINES_PER_CHUNK[compressionValue];
  const chunkCount = Math.ceil(height / linesPerChunk);
  const table = Buffer.alloc(chunkCount * 8);
  const chunkStart = prefix.length + header.length + table.length;
  const chunksByY = [];

  for (let index = 0; index < chunkCount; index += 1) {
    const y = index * linesPerChunk;
    const lines = Math.min(linesPerChunk, height - y);
    const pixelData = Buffer.alloc(width * 2 * lines);
    const chunkHeader = Buffer.alloc(8);
    chunkHeader.writeInt32LE(y, 0);
    chunkHeader.writeUInt32LE(pixelData.length, 4);
    chunksByY.push({ y, bytes: Buffer.concat([chunkHeader, pixelData]) });
  }

  // The offset table is always indexed by increasing Y, while physical
  // chunk storage follows the selected lineOrder.
  const physicalChunks = lineOrderValue === 1 ? [...chunksByY].reverse() : chunksByY;
  const offsetsByY = new Map();
  let offset = chunkStart;
  for (const chunk of physicalChunks) {
    offsetsByY.set(chunk.y, offset);
    offset += chunk.bytes.length;
  }
  for (let index = 0; index < chunksByY.length; index += 1) {
    table.writeBigUInt64LE(BigInt(offsetsByY.get(chunksByY[index].y)), index * 8);
  }

  return Buffer.concat([prefix, header, table, ...physicalChunks.map(chunk => chunk.bytes)]);
}
