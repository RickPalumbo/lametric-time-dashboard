const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const {
  CAPABILITY_STATUS,
  PRE2022_CAPABILITIES,
  OFFICIAL_SOUNDS,
  DOCUMENTED_APP_ACTIONS,
  PRESET_ICONS
} = require('./src/config/capabilities');
const storage = require('./src/config/storage');
const logger = require('./src/services/logger');
const { lametricClient } = require('./src/services/lametricClient');
const { myDataDiyService } = require('./src/services/myDataDiyService');
const zapierModule = require('./src/integrations/zapier');
const homeAssistantModule = require('./src/integrations/homeAssistant');
const antigravityService = require('./src/integrations/antigravity');
const microsoftTodoService = require('./src/integrations/microsoftTodo');
const etfService = require('./src/integrations/etfService');
const { checkLocalNetworkAccess } = require('./src/middleware/localNetworkOnly');

const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let bytes = 0;
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      bytes += Buffer.byteLength(chunk, 'utf8');
      if (bytes > maxBytes) {
        req.destroy();
        reject(new Error('Payload troppo grande.'));
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw || !raw.trim()) {
        return resolve({});
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Formato JSON della richiesta non valido.'));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function serveStaticFile(reqPath, res) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: 'Accesso negato.' });
    return;
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    sendJson(res, 404, { error: 'Risorsa non trovata.' });
    return;
  }
  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(resolved);
  res.writeHead(200, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(content);
}

function createAppServer() {
  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

    // 1. Controllo accesso limitato alla rete locale (LAN / localhost)
    const access = checkLocalNetworkAccess(pathname, req.socket.remoteAddress);
    if (!access.allowed) {
      sendJson(res, 403, {
        ok: false,
        error: access.reason
      });
      return;
    }

    const activePort = server.address()?.port || Number(process.env.DASHBOARD_PORT) || 3000;

    try {
      // --- ENDPOINT UFFICIALE MY DATA DIY (HTTP POLL DAL LAMETRIC) ---
      if (method === 'GET' && pathname === '/api/mydata/feed.json') {
        const isInternalPreview = parsedUrl.searchParams.get('preview') === '1';
        const feedPayload = myDataDiyService.getOfficialFeedPayload(isInternalPreview ? null : access.ip);
        if (!isInternalPreview) {
          logger.info('MY_DATA_DIY', `Richiesta HTTP Poll ricevuta su /api/mydata/feed.json da ${access.ip}`);
        }
        sendJson(res, 200, feedPayload);
        return;
      }

      // --- METADATI E CAPACITÀ DEL MODELLO PRE-2022 ---
      if (method === 'GET' && pathname === '/api/meta') {
        sendJson(res, 200, {
          ok: true,
          capabilityStatus: CAPABILITY_STATUS,
          capabilities: PRE2022_CAPABILITIES,
          officialSounds: OFFICIAL_SOUNDS,
          documentedAppActions: DOCUMENTED_APP_ACTIONS,
          presetIcons: PRESET_ICONS,
          network: {
            lanIps: myDataDiyService.getLocalLanIps(),
            port: activePort
          }
        });
        return;
      }

      // --- CONFIGURAZIONE E CREDENZIALI PROTETTE ---
      if (method === 'GET' && pathname === '/api/config') {
        sendJson(res, 200, {
          ok: true,
          config: storage.getPublicConfig()
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/config/connection') {
        const body = await readJsonBody(req);
        const updated = storage.updateConnectionConfig(body);
        logger.info('DISPOSITIVO', 'Configurazione connessione aggiornata', {
          ip: updated.ip,
          protocol: updated.protocol,
          port: updated.port,
          demoMode: updated.demoMode,
          persistSecrets: updated.persistSecrets,
          hasApiKey: updated.hasApiKey
        });
        sendJson(res, 200, { ok: true, config: updated });
        return;
      }

      if (method === 'POST' && pathname === '/api/config/indicator') {
        const body = await readJsonBody(req);
        const updated = storage.updateIndicatorConfig(body);
        logger.info('MY_DATA_DIY', 'Configurazione Indicator App (Local Push) aggiornata', {
          packageName: updated.indicatorApp.packageName,
          widgetId: updated.indicatorApp.widgetId,
          hasAccessToken: updated.indicatorApp.hasAccessToken
        });
        sendJson(res, 200, { ok: true, config: updated });
        return;
      }

      if (method === 'POST' && pathname === '/api/config/integrations') {
        const body = await readJsonBody(req);
        const updated = storage.updateIntegrationsConfig(body);
        logger.info('INTEGRAZIONI', 'Configurazione moduli integrazioni aggiornata', {
          zapierEnabled: updated.integrations.zapier.enabled,
          haEnabled: updated.integrations.homeAssistant.enabled
        });
        sendJson(res, 200, { ok: true, config: updated });
        return;
      }

      // --- STATO E CONTROLLI DISPOSITIVO (/api/v2/device...) ---
      if (method === 'GET' && pathname === '/api/device/status') {
        const result = await lametricClient.getDeviceStatus();
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'PUT' && pathname === '/api/device/display') {
        const body = await readJsonBody(req);
        const result = await lametricClient.updateDisplay(body);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'PUT' && pathname === '/api/device/audio') {
        const body = await readJsonBody(req);
        const result = await lametricClient.updateAudio(body);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'PUT' && pathname === '/api/device/bluetooth') {
        const body = await readJsonBody(req);
        const result = await lametricClient.updateBluetooth(body);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'GET' && pathname === '/api/device/wifi') {
        const result = await lametricClient.getWifi();
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      // --- NOTIFICHE LOCALI (/api/v2/device/notifications) ---
      if (method === 'GET' && pathname === '/api/notifications') {
        const result = await lametricClient.getNotifications();
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'POST' && pathname === '/api/notifications/test') {
        const testPayload = {
          priority: 'info',
          icon_type: 'info',
          lifeTime: 120000,
          model: {
            cycles: 2,
            frames: [
              {
                icon: 'i2867',
                text: 'Connessione PC OK!'
              }
            ],
            sound: {
              category: 'notifications',
              id: 'positive1',
              repeat: 1
            }
          }
        };
        const result = await lametricClient.sendNotification(testPayload);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'POST' && pathname === '/api/notifications') {
        const body = await readJsonBody(req);
        const result = await lametricClient.sendNotification(body);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'DELETE' && pathname.startsWith('/api/notifications/')) {
        const notifId = pathname.slice('/api/notifications/'.length);
        const result = await lametricClient.deleteNotification(notifId);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      // --- APP E WIDGET (/api/v2/device/apps) ---
      if (method === 'GET' && pathname === '/api/apps') {
        const result = await lametricClient.getApps();
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'PUT' && pathname === '/api/apps/switch') {
        const body = await readJsonBody(req);
        const result = await lametricClient.switchApp(body.direction);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'PUT' && pathname === '/api/apps/activate') {
        const body = await readJsonBody(req);
        const result = await lametricClient.activateWidget(body.packageName, body.widgetId);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'POST' && pathname === '/api/apps/action') {
        const body = await readJsonBody(req);
        const result = await lametricClient.executeAppAction(body.packageName, body.widgetId, {
          id: body.id,
          params: body.params || {},
          activate: body.activate !== false
        });
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      // --- PANNELLO MY DATA DIY E LOCAL PUSH ---
      if (method === 'GET' && pathname === '/api/mydata/config') {
        const deviceIp = storage.getInternalCredentials().ip;
        sendJson(res, 200, {
          ok: true,
          mydata: myDataDiyService.getConfigAndStats(activePort, deviceIp)
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/mydata/config') {
        const body = await readJsonBody(req);
        myDataDiyService.updateConfig(body);
        const deviceIp = storage.getInternalCredentials().ip;
        sendJson(res, 200, {
          ok: true,
          mydata: myDataDiyService.getConfigAndStats(activePort, deviceIp)
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/mydata/push-indicator') {
        const payload = myDataDiyService.getOfficialFeedPayload(null);
        const result = await lametricClient.pushToIndicatorWidget(payload);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      // --- INTEGRAZIONI CON SERVIZI TERZI (MODULI SEPARATI) ---
      if (method === 'GET' && pathname === '/api/integrations/info') {
        sendJson(res, 200, {
          ok: true,
          zapier: zapierModule.getDataDisclosure(),
          homeAssistant: homeAssistantModule.getDataDisclosure(),
          config: storage.getPublicConfig().integrations
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/zapier/test') {
        const body = await readJsonBody(req);
        const result = await zapierModule.sendOutboundWebhook('manual_test', body);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/zapier/incoming') {
        const body = await readJsonBody(req);
        const result = await zapierModule.handleIncomingWebhook(req.headers, body);
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/ha/sync') {
        const body = await readJsonBody(req);
        const result = await homeAssistantModule.syncEntityState({
          notifyDevice: Boolean(body.notifyDevice)
        });
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      // --- MONITOR TOKEN ANTIGRAVITY ---
      if (method === 'GET' && pathname === '/api/integrations/antigravity/tokens') {
        const metrics = antigravityService.getMetrics(true);
        sendJson(res, 200, { ok: true, metrics });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/antigravity/settings') {
        const body = await readJsonBody(req);
        const metrics = antigravityService.updateSettings(body);
        const deviceIp = storage.getInternalCredentials().ip;
        sendJson(res, 200, {
          ok: true,
          metrics,
          mydata: myDataDiyService.getConfigAndStats(activePort, deviceIp)
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/antigravity/notify') {
        const metrics = antigravityService.getMetrics(true);
        const frames = [
          {
            icon: metrics.ringIconDataUri,
            goalData: {
              start: 0,
              current: metrics.percentRemaining,
              end: 100,
              unit: '%'
            }
          },
          {
            icon: metrics.ringIconDataUri,
            text: `OGGI ${metrics.formatted.today}`
          },
          {
            icon: 'i34',
            text: `TOT ${metrics.formatted.total}`
          }
        ];
        const result = await lametricClient.sendNotification({
          priority: 'info',
          icon_type: 'none',
          lifeTime: 60000,
          model: {
            cycles: 2,
            frames
          }
        });
        sendJson(res, 200, {
          ok: true,
          result,
          text: `${metrics.percentRemaining}% RIMASTO • OGGI ${metrics.formatted.today} • TOT ${metrics.formatted.total}`
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/antigravity/add-to-mydata') {
        const optimalFrames = antigravityService.buildOptimalLaMetricFrames();
        myDataDiyService.updateConfig({
          frames: optimalFrames,
          enableDynamicPlaceholders: true
        });
        const deviceIp = storage.getInternalCredentials().ip;
        sendJson(res, 200, {
          ok: true,
          added: true,
          mydata: myDataDiyService.getConfigAndStats(activePort, deviceIp)
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/antigravity/task-finished') {
        const body = await readJsonBody(req);
        const out = await antigravityService.sendTaskFinishedNotification(
          lametricClient,
          body.message || 'AGY HA FINITO! CONTROLLA IL PC'
        );
        sendJson(res, 200, { ok: true, ...out });
        return;
      }

      // --- MICROSOFT TO DO (IMPEGNI OGGI OGNI ORA + PROSSIMI GIORNI MATTINA/SERA) ---
      if (method === 'GET' && pathname === '/api/integrations/todo') {
        const summary = microsoftTodoService.getTasksSummary();
        sendJson(res, 200, { ok: true, todo: summary });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/todo/settings') {
        const body = await readJsonBody(req);
        const summary = microsoftTodoService.updateSettings(body);
        sendJson(res, 200, { ok: true, todo: summary });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/todo/notify-today') {
        const out = await microsoftTodoService.sendTodayNotification(lametricClient);
        sendJson(res, 200, { ok: true, ...out });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/todo/notify-upcoming') {
        const out = await microsoftTodoService.sendUpcomingNotification(lametricClient);
        sendJson(res, 200, { ok: true, ...out });
        return;
      }

      // --- ETF VANGUARD LIFESTRATEGY 60% EQUITY UCITS ETF (EUR) ACC (VNGA60.MI) ---
      if (method === 'GET' && pathname === '/api/integrations/etf') {
        const quote = await etfService.refreshQuote();
        sendJson(res, 200, { ok: true, etf: quote });
        return;
      }

      if (method === 'POST' && pathname === '/api/integrations/etf/notify') {
        const out = await etfService.sendQuoteNotification(lametricClient);
        sendJson(res, 200, { ok: true, ...out });
        return;
      }

      // --- REGISTRO LOCALE OPERAZIONI ED ERRORI (SENZA SEGRETI) ---
      if (method === 'GET' && pathname === '/api/logs') {
        const level = parsedUrl.searchParams.get('level') || 'ALL';
        const category = parsedUrl.searchParams.get('category') || 'ALL';
        const logs = logger.getLogs({ level, category, limit: 150 });
        sendJson(res, 200, { ok: true, logs });
        return;
      }

      if (method === 'DELETE' && pathname === '/api/logs') {
        logger.clear();
        logger.info('SISTEMA', 'Registro locale azzerato dall’utente');
        sendJson(res, 200, { ok: true, logs: logger.getLogs() });
        return;
      }

      // Se inizia con /api/ ma non corrisponde ad alcun endpoint documentato
      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, {
          ok: false,
          error: `Endpoint locale ${method} ${pathname} non trovato.`
        });
        return;
      }

      // --- FILE STATICI FRONTEND ---
      if (method === 'GET' || method === 'HEAD') {
        serveStaticFile(pathname, res);
        return;
      }

      sendJson(res, 405, { ok: false, error: 'Metodo HTTP non consentito.' });
    } catch (err) {
      const statusCode = err.statusCode || 400;
      logger.error('SISTEMA', `Errore durante ${method} ${pathname}: ${err.message}`, {
        code: err.code || 'ERROR',
        statusCode
      });
      sendJson(res, statusCode, {
        ok: false,
        error: err.message || 'Errore interno del server.',
        code: err.code || 'ERROR'
      });
    }
  });

  return server;
}

if (require.main === module) {
  const host = process.env.DASHBOARD_HOST || '0.0.0.0';
  const port = Number(process.env.DASHBOARD_PORT) || 3000;
  const server = createAppServer();

  server.listen(port, host, () => {
    const lanIps = myDataDiyService.getLocalLanIps();
    // Avvia i servizi automatici in background (To Do ogni ora + 10:00/20:00, ETF VNGA60.MI, Watcher fine lavoro Antigravity)
    microsoftTodoService.startScheduler(lametricClient);
    etfService.startAutoRefresh();
    antigravityService.startCompletionWatcher(lametricClient);

    logger.info('SISTEMA', `Dashboard LaMetric TIME (Pre-2022) avviata su http://localhost:${port}`, {
      host,
      port,
      lanIps,
      demoMode: storage.getPublicConfig().demoMode
    });
    console.log('====================================================================');
    console.log('  DASHBOARD LOCALE LAMETRIC TIME (MODELLI PRE-2022) ATTIVA');
    console.log('====================================================================');
    console.log(`  Interfaccia Web sul PC:   http://localhost:${port}`);
    lanIps.forEach((ip) => {
      console.log(`  URL My Data DIY (LAN):    http://${ip}:${port}/api/mydata/feed.json`);
    });
    console.log(`  Modalità Demo iniziale:   ${storage.getPublicConfig().demoMode ? 'ATTIVA (nessun comando reale inviato)' : 'DISATTIVATA (connessione reale)'}`);
    console.log('====================================================================');
  });
}

module.exports = { createAppServer };
