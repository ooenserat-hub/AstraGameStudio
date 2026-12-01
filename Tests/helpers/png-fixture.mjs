import { deflateSync } from 'node:zlib';

const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
  return value >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length, 0);
  name.copy(result, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return result;
}

export function createPng(width = 64, height = 64) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const row = Buffer.alloc(1 + width * 4);
  const compressed = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', compressed), chunk('IEND', Buffer.alloc(0))]);
}


export function splitPngIdatWithAncillaryChunk(png) {
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (type === 'IDAT') {
      const data = png.subarray(offset + 8, offset + 8 + length);
      const split = Math.max(1, Math.floor(data.length / 2));
      return Buffer.concat([
        png.subarray(0, offset),
        chunk('IDAT', data.subarray(0, split)),
        chunk('tEXt', Buffer.from('Comment\\0interrupted', 'ascii')),
        chunk('IDAT', data.subarray(split)),
        png.subarray(end),
      ]);
    }
    offset = end;
  }
  throw new Error('PNG fixture has no IDAT chunk');
}


export function insertPngChunkBeforeIdat(png, type, data = Buffer.alloc(0)) {
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const currentType = png.toString('ascii', offset + 4, offset + 8);
    if (currentType === 'IDAT') {
      return Buffer.concat([png.subarray(0, offset), chunk(type, data), png.subarray(offset)]);
    }
    offset += 12 + length;
  }
  throw new Error('PNG fixture has no IDAT chunk');
}


export function insertEmptyIdatChunk(png) {
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (type === 'IDAT') {
      const firstData = png.subarray(offset + 8, offset + 8 + length);
      const split = Math.max(1, Math.floor(firstData.length / 2));
      return Buffer.concat([
        png.subarray(0, offset),
        chunk('IDAT', firstData.subarray(0, split)),
        chunk('IDAT', Buffer.alloc(0)),
        chunk('IDAT', firstData.subarray(split)),
        png.subarray(end),
      ]);
    }
    offset = end;
  }
  throw new Error('PNG fixture has no IDAT chunk');
}


export function setPngColorType(png, colorType, bitDepth = 8) {
  const header = Buffer.from(png.subarray(16, 29));
  header[8] = bitDepth;
  header[9] = colorType;
  return Buffer.concat([png.subarray(0, 8), chunk('IHDR', header), png.subarray(33)]);
}
