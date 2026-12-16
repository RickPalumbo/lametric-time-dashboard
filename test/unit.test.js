const test = require('node:test');
const assert = require('node:assert/strict');

const { crc32, encodeRgbaPng8x8 } = require('../src/utils/png8x8');
const antigravity = require('../src/integrations/antigravity');
const etfService = require('../src/integrations/etfService');
const storage = require('../src/config/storage');

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

test('png8x8: CRC32 matches official IEEE 802.3 test vector', () => {
  assert.equal(crc32(Buffer.from('123456789', 'ascii')), 0xcbf43926);
});

test('png8x8: encodeRgbaPng8x8 outputs a valid 8x8 RGBA PNG and rejects invalid grids', () => {
  const grid = Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: 8 }, (__, c) => ((r + c) % 2 === 0 ? [0, 230, 118] : [0, 0, 0]))
  );

  const { buffer, dataUri } = encodeRgbaPng8x8(grid);
  assert.equal(buffer.subarray(0, 8).equals(PNG_SIGNATURE), true);
  assert.equal(buffer.subarray(12, 16).toString('ascii'), 'IHDR');
  assert.equal(buffer.readUInt32BE(16), 8); // width
  assert.equal(buffer.readUInt32BE(20), 8); // height
  assert.equal(buffer[24], 8); // bit depth
  assert.equal(buffer[25], 6); // RGBA
  assert.equal(buffer.includes(Buffer.from('IDAT', 'ascii')), true);
  assert.equal(buffer.includes(Buffer.from('IEND', 'ascii')), true);
  assert.equal(dataUri.startsWith('data:image/png;base64,'), true);

  assert.throws(() => encodeRgbaPng8x8([]), /8x8 pixel grid/);
  assert.throws(
    () => encodeRgbaPng8x8(Array.from({ length: 8 }, () => [[0, 0, 0]])),
    /8x8 pixel grid/
  );
});

test('antigravity: circular ring icon, token formatting, and My Data DIY frames', () => {
  for (const pct of [0, 50, 100]) {
    const icon = antigravity.generateCircularRingIcon(pct);
    assert.equal(icon.dataUri.startsWith('data:image/png;base64,'), true);
    assert.equal(icon.hexGrid.length, 8);
    assert.equal(icon.hexGrid.every((row) => row.length === 8), true);
  }

  assert.equal(antigravity.formatTokenCount(0), '0');
  assert.equal(antigravity.formatTokenCount(500), '500');
  assert.equal(antigravity.formatTokenCount(1500), '2k');
  assert.equal(antigravity.formatTokenCount(1250000), '1.3M');

  const frames = antigravity.buildOptimalLaMetricFrames();
  assert.equal(Array.isArray(frames), true);
  assert.equal(frames.length, 4);
  assert.equal(Boolean(frames[0].goalData), true);
  assert.equal(frames[3].text, '{{vnga60_full}}');
});

test('etfService: trend icons are distinct valid PNGs and cached quote has expected schema', () => {
  const upIcon = etfService.generateStockTrendIcon(true);
  const downIcon = etfService.generateStockTrendIcon(false);

  assert.equal(upIcon.startsWith('data:image/png;base64,'), true);
  assert.equal(downIcon.startsWith('data:image/png;base64,'), true);
  assert.notEqual(upIcon, downIcon);

  const quote = etfService.getQuoteSync();
  assert.equal(typeof quote.price, 'number');
  assert.equal(typeof quote.symbol, 'string');
  assert.equal(typeof quote.formatted?.displayLaMetric, 'string');
});

test('storage: AES-256-GCM encryption round-trip and tamper detection', () => {
  const payload = { apiKey: 'secret-demo-key', token: 'tok-123' };
  const encrypted = storage._encryptObject(payload);

  assert.equal(encrypted.algorithm, 'aes-256-gcm');
  assert.deepEqual(storage._decryptObject(encrypted), payload);

  const tampered = {
    ...encrypted,
    authTag: encrypted.authTag.replace(/./g, (ch) => (ch === '0' ? '1' : '0'))
  };
  assert.throws(() => storage._decryptObject(tampered));
});
