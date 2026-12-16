const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { createAppServer } = require('../server');
const logger = require('../src/services/logger');
const storage = require('../src/config/storage');
const { validateNotificationPayload, isValidLocalIp } = require('../src/services/lametricClient');
const { validateMyDataFrames } = require('../src/services/myDataDiyService');
const { checkLocalNetworkAccess } = require('../src/middleware/localNetworkOnly');

async function requestJson(baseUrl, path, { method = 'GET', body = null, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('1. Sicurezza rete locale: blocca IP pubblici e accetta solo localhost e LAN RFC1918', () => {
  assert.equal(checkLocalNetworkAccess('/', '127.0.0.1').allowed, true);
  assert.equal(checkLocalNetworkAccess('/', '::1').allowed, true);
  assert.equal(checkLocalNetworkAccess('/api/mydata/feed.json', '192.168.1.55').allowed, true);
  assert.equal(checkLocalNetworkAccess('/api/device/status', '10.0.0.15').allowed, true);
  assert.equal(checkLocalNetworkAccess('/api/device/status', '8.8.8.8').allowed, false);
  assert.equal(isValidLocalIp('192.168.1.50'), true);
  assert.equal(isValidLocalIp('8.8.4.4'), false);
});

test('2. Logger sicuro: oscura automaticamente API Key, token e header Authorization', () => {
  const sampleSecret = 'SUPER_SECRET_LAMETRIC_KEY_998877';
  logger.registerSecret(sampleSecret);

  const entry = logger.info(
    'SICUREZZA',
    `Tentativo con Basic ZGV2OlNVUEVSX1NFQ1JFVA== e chiave ${sampleSecret}`,
    {
      apiKey: sampleSecret,
      Authorization: 'Bearer tok_123456',
      nested: {
        password: 'mia_password',
        safeField: 'visibile'
      }
    }
  );

  assert.equal(entry.message.includes(sampleSecret), false);
  assert.equal(entry.message.includes('[REDATTO]'), true);
  assert.equal(entry.details.apiKey, '[REDATTO]');
  assert.equal(entry.details.Authorization, '[REDATTO]');
  assert.equal(entry.details.nested.password, '[REDATTO]');
  assert.equal(entry.details.nested.safeField, 'visibile');
});

test('3. Validazione schema ufficiale notifiche (/api/v2/device/notifications) e My Data DIY', () => {
  const validNotif = validateNotificationPayload({
    priority: 'warning',
    icon_type: 'alert',
    lifeTime: 60000,
    model: {
      cycles: 3,
      frames: [{ icon: 'i2867', text: 'Test Allarme' }],
      sound: { category: 'alarms', id: 'alarm1', repeat: 2 }
    }
  });

  assert.equal(validNotif.priority, 'warning');
  assert.equal(validNotif.model.cycles, 3);
  assert.equal(validNotif.model.sound.id, 'alarm1');

  assert.throws(() => {
    validateNotificationPayload({
      model: {
        frames: [{ icon: 'i2867', text: 'Suono inesistente' }],
        sound: { category: 'notifications', id: 'suono_inventato_non_documentato' }
      }
    });
  }, /non fa parte dei suoni ufficiali documentati/);

  const validFrames = validateMyDataFrames([
    { icon: 'i3421', text: 'Temperatura 22C', duration: 4000 }
  ]);
  assert.equal(validFrames.length, 1);
  assert.equal(validFrames[0].duration, 4000);
});

test('4. Test end-to-end del server Dashboard in Modalità Demo e con Mock LaMetric API v2', async () => {
  const fs = require('fs');
  const path = require('path');
  const dataDir = path.join(__dirname, '..', 'data');
  const trackedFiles = ['config.json', 'secrets.enc.json', 'secret.key', 'logs.json'].map((name) => {
    const filePath = path.join(dataDir, name);
    return {
      filePath,
      original: fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null
    };
  });

  // Avvia un server Mock che simula il firmware reale di un LaMetric TIME pre-2022 sulla porta locale
  let lastMockAuthHeader = null;
  let lastMockAction = null;

  const mockLametric = http.createServer((req, res) => {
    lastMockAuthHeader = req.headers.authorization;
    res.setHeader('Content-Type', 'application/json');

    if (req.url === '/api/v2/device' && req.method === 'GET') {
      res.end(
        JSON.stringify({
          id: 'REAL-MOCK-1',
          name: 'LaMetric Salotto Pre-2022',
          serial_number: 'LM15001122',
          os_version: '2.2.2',
          model: 'LM 37X8',
          audio: { volume: 35 },
          display: { brightness: 80, brightness_mode: 'auto' },
          bluetooth: { active: false, name: 'LM1500' },
          wifi: { essid: 'CasaWiFi', ip: '127.0.0.1', strength: 92 }
        })
      );
      return;
    }

    if (req.url === '/api/v2/device/notifications' && req.method === 'POST') {
      res.statusCode = 201;
      res.end(JSON.stringify({ success: { id: '42', path: '/api/v2/device/notifications/42' } }));
      return;
    }

    if (req.url.endsWith('/actions') && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        lastMockAction = JSON.parse(body);
        res.end(JSON.stringify({ success: { action: lastMockAction.id } }));
      });
      return;
    }

    res.end(JSON.stringify({ ok: true }));
  });

  await new Promise((resolve) => mockLametric.listen(0, '127.0.0.1', resolve));
  const mockPort = mockLametric.address().port;

  const appServer = createAppServer();
  await new Promise((resolve) => appServer.listen(0, '127.0.0.1', resolve));
  const appPort = appServer.address().port;
  const baseUrl = `http://127.0.0.1:${appPort}`;

  try {
    // 4.1 Verifica endpoint My Data DIY (/api/mydata/feed.json) con i 3 frame Token Antigravity e anello verde PNG 8x8
    const feedRes = await requestJson(baseUrl, '/api/mydata/feed.json');
    assert.equal(feedRes.status, 200);
    assert.equal(Array.isArray(feedRes.data.frames), true);
    assert.equal(feedRes.data.frames.length >= 3, true);
    assert.equal(feedRes.data.frames[0].icon.startsWith('data:image/png;base64,'), true);
    assert.equal(typeof feedRes.data.frames[0].goalData?.current, 'number');
    assert.equal(feedRes.data.frames[0].goalData?.unit, '%');
    assert.equal(feedRes.data.frames[1].text.startsWith('OGGI '), true);
    assert.equal(feedRes.data.frames[2].text.startsWith('TOT '), true);
    assert.equal(feedRes.data.frames[3].text.startsWith('VNGA60 '), true);

    // 4.1b Verifica integrazione Microsoft To Do e ETF VNGA60.MI
    const todoRes = await requestJson(baseUrl, '/api/integrations/todo');
    assert.equal(todoRes.status, 200);
    assert.equal(todoRes.data.ok, true);
    assert.equal(Array.isArray(todoRes.data.todo.todayTasks), true);
    assert.equal(Array.isArray(todoRes.data.todo.upcomingTasks), true);

    const etfRes = await requestJson(baseUrl, '/api/integrations/etf');
    assert.equal(etfRes.status, 200);
    assert.equal(etfRes.data.ok, true);
    assert.equal(etfRes.data.etf.symbol, 'VNGA60.MI');
    assert.equal(typeof etfRes.data.etf.price, 'number');

    // 4.2 Verifica che le integrazioni disabilitate non inviino nulla
    await requestJson(baseUrl, '/api/config/integrations', {
      method: 'POST',
      body: { zapier: { enabled: false }, homeAssistant: { enabled: false } }
    });
    const zapDisabled = await requestJson(baseUrl, '/api/integrations/zapier/test', {
      method: 'POST',
      body: { message: 'Test' }
    });
    assert.equal(zapDisabled.status, 403);

    // 4.3 Verifica comunicazione reale (Demo Mode = false) verso il Mock LaMetric pre-2022
    const cfgRes = await requestJson(baseUrl, '/api/config/connection', {
      method: 'POST',
      body: {
        ip: '127.0.0.1',
        protocol: 'http',
        port: mockPort,
        demoMode: false,
        persistSecrets: false,
        apiKey: 'CHIAVE_TEST_LOCALE_123456'
      }
    });
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.data.config.hasApiKey, true);
    // Verifica che l'API Key non venga mai esposta in chiaro nella risposta di /api/config
    assert.equal(JSON.stringify(cfgRes.data).includes('CHIAVE_TEST_LOCALE_123456'), false);

    const devStatus = await requestJson(baseUrl, '/api/device/status');
    assert.equal(devStatus.status, 200);
    assert.equal(devStatus.data.demoMode, false);
    assert.equal(devStatus.data.data.name, 'LaMetric Salotto Pre-2022');
    const expectedBasic = 'Basic ' + Buffer.from('dev:CHIAVE_TEST_LOCALE_123456').toString('base64');
    assert.equal(lastMockAuthHeader, expectedBasic);

    // Invio notifica di prova al Mock LaMetric
    const testNotif = await requestJson(baseUrl, '/api/notifications/test', { method: 'POST' });
    assert.equal(testNotif.status, 200);
    assert.equal(testNotif.data.data.success.id, '42');

    // Esecuzione azione app documentata (radio.play)
    const actionRes = await requestJson(baseUrl, '/api/apps/action', {
      method: 'POST',
      body: {
        packageName: 'com.lametric.radio',
        widgetId: 'wid1',
        id: 'radio.play',
        params: {},
        activate: true
      }
    });
    assert.equal(actionRes.status, 200);
    assert.equal(lastMockAction.id, 'radio.play');
  } finally {
    for (const { filePath, original } of trackedFiles) {
      if (original !== null) {
        fs.writeFileSync(filePath, original, 'utf8');
      } else if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
    await new Promise((resolve) => appServer.close(resolve));
    await new Promise((resolve) => mockLametric.close(resolve));
  }
});
