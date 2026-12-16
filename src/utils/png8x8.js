const zlib = require('zlib');

// Standard IEEE 802.3 CRC-32 lookup table for W3C-compliant PNG chunks
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

/**
 * Computes the IEEE 802.3 CRC-32 checksum for a Buffer.
 */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Builds a PNG chunk (length + 4-byte ASCII type + payload + CRC32).
 */
function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Encodes an 8x8 pixel grid of [r, g, b] or [r, g, b, a] tuples into an RGBA PNG
 * without any external imaging dependencies.
 */
function encodeRgbaPng8x8(grid) {
  if (!Array.isArray(grid) || grid.length !== 8 || grid.some((row) => !Array.isArray(row) || row.length !== 8)) {
    throw new Error('encodeRgbaPng8x8 requires an 8x8 pixel grid.');
  }

  // 8 scanlines, each prefixed with filter byte 0 (None) + 8 RGBA pixels
  const rawScanlines = Buffer.alloc(8 * (1 + 8 * 4));
  let offset = 0;
  for (let r = 0; r < 8; r++) {
    rawScanlines[offset++] = 0;
    for (let c = 0; c < 8; c++) {
      const pixel = grid[r][c];
      if (!Array.isArray(pixel) || pixel.length < 3) {
        throw new Error(`Invalid pixel at (${r}, ${c}): expected [r, g, b] or [r, g, b, a].`);
      }
      const red = Math.max(0, Math.min(255, Number(pixel[0]) || 0));
      const green = Math.max(0, Math.min(255, Number(pixel[1]) || 0));
      const blue = Math.max(0, Math.min(255, Number(pixel[2]) || 0));
      const alpha =
        pixel.length >= 4 && pixel[3] !== undefined
          ? Math.max(0, Math.min(255, Number(pixel[3]) || 0))
          : red === 0 && green === 0 && blue === 0
            ? 0
            : 255;

      rawScanlines[offset++] = red;
      rawScanlines[offset++] = green;
      rawScanlines[offset++] = blue;
      rawScanlines[offset++] = alpha;
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(8, 0); // width = 8
  ihdr.writeUInt32BE(8, 4); // height = 8
  ihdr[8] = 8; // bit depth = 8
  ihdr[9] = 6; // color type = 6 (RGBA)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idatData = zlib.deflateSync(rawScanlines);
  const buffer = Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idatData),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);

  return {
    buffer,
    dataUri: `data:image/png;base64,${buffer.toString('base64')}`
  };
}

module.exports = {
  crc32,
  makePngChunk,
  encodeRgbaPng8x8
};
