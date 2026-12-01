import { open } from 'node:fs/promises';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHUNK_TYPES = /^[A-Za-z]{4}$/;
const CRITICAL_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND']);
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
  return value >>> 0;
});

function updateCrc(crc, bytes) {
  let value = crc;
  for (const byte of bytes) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return value >>> 0;
}

async function readExact(handle, length, position) {
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await handle.read(buffer, offset, length - offset, position + offset);
    if (bytesRead === 0) throw new Error('PNG ended before the declared chunk boundary');
    offset += bytesRead;
  }
  return buffer;
}

export async function validatePngFile(filePath, expectedSize) {
  const handle = await open(filePath, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size !== expectedSize || info.size < 45) {
      throw new Error('PNG is truncated or changed while being validated');
    }
    const signature = await readExact(handle, 8, 0);
    if (!signature.equals(SIGNATURE)) throw new Error('PNG signature is invalid');

    let offset = 8;
    let chunkCount = 0;
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = -1;
    let sawPalette = false;
    let sawHeader = false;
    let sawData = false;
    let dataEnded = false;
    let sawEnd = false;

    while (offset < info.size) {
      if (++chunkCount > 100000) throw new Error('PNG exceeds the chunk-count limit');
      if (info.size - offset < 12) throw new Error('PNG has a truncated chunk header');
      const chunkHeader = await readExact(handle, 8, offset);
      const length = chunkHeader.readUInt32BE(0);
      if (length > 0x7fffffff) throw new Error('PNG chunk length exceeds the specification limit');
      const typeBytes = chunkHeader.subarray(4, 8);
      const type = typeBytes.toString('ascii');
      if ([...typeBytes].some(byte => !((byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a))) ||
          !CHUNK_TYPES.test(type) || typeBytes[2] < 0x41 || typeBytes[2] > 0x5a) {
        throw new Error('PNG contains an invalid chunk type or lowercase reserved bit');
      }
      if (typeBytes[0] >= 0x41 && typeBytes[0] <= 0x5a && !CRITICAL_CHUNKS.has(type)) {
        throw new Error('PNG contains an unknown critical chunk');
      }
      const end = offset + 12 + length;
      if (!Number.isSafeInteger(end) || end > info.size) throw new Error('PNG chunk exceeds the file boundary');

      if (!sawHeader && type !== 'IHDR') throw new Error('PNG must begin with IHDR');
      if (type === 'IHDR') {
        if (sawHeader || length !== 13) throw new Error('PNG IHDR chunk is missing, duplicated, or malformed');
        const header = await readExact(handle, 13, offset + 8);
        width = header.readUInt32BE(0);
        height = header.readUInt32BE(4);
        bitDepth = header[8];
        colorType = header[9];
        const validDepths = {
          0: [1, 2, 4, 8, 16],
          2: [8, 16],
          3: [1, 2, 4, 8],
          4: [8, 16],
          6: [8, 16],
        };
        if (!width || !height || width > 0x7fffffff || height > 0x7fffffff || !validDepths[colorType]?.includes(bitDepth) ||
            header[10] !== 0 || header[11] !== 0 || ![0, 1].includes(header[12])) {
          throw new Error('PNG IHDR contains invalid dimensions or encoding fields');
        }
        sawHeader = true;
      } else if (type === 'PLTE') {
        if (sawPalette || sawData || [0, 4].includes(colorType) || length === 0 || length > 768 || length % 3 !== 0) {
          throw new Error('PNG PLTE is duplicated, misplaced, prohibited, or malformed');
        }
        if (colorType === 3 && length / 3 > 2 ** bitDepth) throw new Error('PNG palette has more entries than its bit depth permits');
        sawPalette = true;
      } else if (type === 'IDAT') {
        if (dataEnded) throw new Error('PNG IDAT chunks must be contiguous');
        if (colorType === 3 && !sawPalette) throw new Error('Indexed PNG is missing its required PLTE chunk');
        sawData = true;
      } else {
        if (sawData) dataEnded = true;
        if (type === 'IEND') {
          if (length !== 0 || !sawData || (colorType === 3 && !sawPalette)) throw new Error('PNG IEND is malformed or required image data/palette is missing');
          sawEnd = true;
        }
      }

      let crc = updateCrc(0xffffffff, typeBytes);
      let remaining = length;
      let dataPosition = offset + 8;
      while (remaining > 0) {
        const amount = Math.min(64 * 1024, remaining);
        const block = await readExact(handle, amount, dataPosition);
        crc = updateCrc(crc, block);
        dataPosition += amount;
        remaining -= amount;
      }
      const expectedCrc = (await readExact(handle, 4, offset + 8 + length)).readUInt32BE(0);
      if (((crc ^ 0xffffffff) >>> 0) !== expectedCrc) throw new Error('PNG chunk CRC validation failed');

      offset = end;
      if (sawEnd) {
        if (offset !== info.size) throw new Error('PNG contains data after IEND');
        break;
      }
    }

    if (!sawHeader || !sawData || !sawEnd) throw new Error('PNG is missing required IHDR, IDAT, or IEND chunks');
    return { width, height, chunkCount };
  } finally {
    await handle.close();
  }
}
