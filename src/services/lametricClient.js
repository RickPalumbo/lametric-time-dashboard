const http = require('http');
const https = require('https');
const net = require('net');
const storage = require('../config/storage');
const demoState = require('./demoState');
const logger = require('./logger');
const { OFFICIAL_SOUNDS } = require('../config/capabilities');

/**
 * Verifica che l'IP configurato appartenga a una rete locale privata (RFC1918 / loopback / link-local)
 * per evitare che la dashboard contatti indirizzi pubblici su Internet.
 */
function isValidLocalIp(ip) {
  if (!ip || typeof ip !== 'string') return false;
  const trimmed = ip.trim();
  if (net.isIPv4(trimmed)) {
    const parts = trimmed.split('.').map(Number);
    // 10.0.0.0/8
    if (parts[0] === 10) return true;
    // 172.16.0.0/12
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    // 192.168.0.0/16
    if (parts[0] === 192 && parts[1] === 168) return true;
    // 127.0.0.0/8 (loopback per test locali)
    if (parts[0] === 127) return true;
    // 169.254.0.0/16 (link-local)
    if (parts[0] === 169 && parts[1] === 254) return true;
    return false;
  }
  // Hostname mDNS locale (es. lametric.local)
  if (/^[a-zA-Z0-9-]+\.local$/i.test(trimmed) || trimmed === 'localhost') {
    return true;
  }
  return false;
}

/**
 * Convalida e normalizza il payload di una notifica secondo lo schema ufficiale
 * POST /api/v2/device/notifications
 */
function validateNotificationPayload(input = {}) {
  const priorityAllowed = ['info', 'warning', 'critical'];
  const iconTypeAllowed = ['none', 'info', 'alert'];

  const priority = priorityAllowed.includes(input.priority) ? input.priority : 'info';
  const icon_type = iconTypeAllowed.includes(input.icon_type) ? input.icon_type : 'none';

  let lifeTime = 120000;
  if (input.lifeTime !== undefined) {
    const lt = Number(input.lifeTime);
    if (!Number.isFinite(lt) || lt < 1000 || lt > 86400000) {
      throw new Error('Il parametro lifeTime (permanenza in coda) deve essere compreso tra 1000 ms (1s) e 86400000 ms (24h).');
    }
    lifeTime = Math.round(lt);
  }

  const rawModel = input.model || input;
  let cycles = 1;
  if (rawModel.cycles !== undefined) {
    const c = Number(rawModel.cycles);
    if (!Number.isInteger(c) || c < 0 || c > 100) {
      throw new Error('Il parametro cycles (cicli di visualizzazione) deve essere un intero tra 0 (persistente) e 100.');
    }
    cycles = c;
  }

  const rawFrames = Array.isArray(rawModel.frames) ? rawModel.frames : [];
  if (rawFrames.length === 0 || rawFrames.length > 20) {
    throw new Error('La notifica deve contenere da 1 a 20 frame (model.frames).');
  }

  const frames = rawFrames.map((frame, index) => {
    if (!frame || typeof frame !== 'object') {
      throw new Error(`Il frame #${index + 1} non è valido.`);
    }
    const cleanFrame = {};
    if (frame.icon !== undefined && String(frame.icon).trim() !== '') {
      cleanFrame.icon = String(frame.icon).trim();
    }
    if (frame.goalData && typeof frame.goalData === 'object') {
      const start = Number(frame.goalData.start ?? 0);
      const current = Number(frame.goalData.current ?? 0);
      const end = Number(frame.goalData.end ?? 100);
      if (Number.isNaN(start) || Number.isNaN(current) || Number.isNaN(end)) {
        throw new Error(`Il frame #${index + 1} contiene valori goalData non numerici.`);
      }
      cleanFrame.goalData = {
        start,
        current,
        end,
        unit: String(frame.goalData.unit || '%').slice(0, 8)
      };
    } else if (Array.isArray(frame.chartData) && frame.chartData.length > 0) {
      const nums = frame.chartData.map(Number).filter((n) => Number.isFinite(n));
      if (nums.length < 2) {
        throw new Error(`Il frame #${index + 1} con chartData richiede almeno 2 valori numerici.`);
      }
      cleanFrame.chartData = nums.slice(0, 37).map((n) => Math.round(n));
    } else {
      const text = String(frame.text ?? '').trim();
      if (!text && !cleanFrame.icon) {
        throw new Error(`Il frame #${index + 1} deve contenere almeno un testo o un'icona.`);
      }
      cleanFrame.text = text.slice(0, 180);
    }
    return cleanFrame;
  });

  const model = {
    frames,
    cycles
  };

  if (rawModel.sound && typeof rawModel.sound === 'object' && rawModel.sound.id) {
    const category = rawModel.sound.category === 'alarms' ? 'alarms' : 'notifications';
    const soundId = String(rawModel.sound.id).trim();
    const validList = OFFICIAL_SOUNDS[category] || [];
    if (!validList.includes(soundId)) {
      throw new Error(`L'ID suono "${soundId}" non fa parte dei suoni ufficiali documentati per la categoria "${category}".`);
    }
    const repeat = Math.max(0, Math.min(20, Number(rawModel.sound.repeat ?? 1) || 1));
    model.sound = {
      category,
      id: soundId,
      repeat
    };
  }

  return {
    priority,
    icon_type,
    lifeTime,
    model
  };
}

class LaMetricClient {
  /**
   * Esegue una richiesta HTTP/HTTPS verso il dispositivo LaMetric sulla rete locale.
   */
  async _request(method, endpointPath, body = null, customOpts = {}) {
    const creds = storage.getInternalCredentials();

    if (!isValidLocalIp(creds.ip)) {
      const err = new Error(
        'Indirizzo IP del LaMetric mancante o non appartenente alla rete locale (es. 192.168.x.x). Configuralo nella sezione Dispositivo o attiva la Modalità Demo.'
      );
      err.code = 'INVALID_LOCAL_IP';
      err.statusCode = 400;
      throw err;
    }

    if (!customOpts.skipBasicAuth && (!creds.apiKey || !creds.apiKey.trim())) {
      const err = new Error(
        'Device API Key non configurata. Inserisci la tua API Key (da developer.lametric.com) nella sezione Dispositivo.'
      );
      err.code = 'MISSING_API_KEY';
      err.statusCode = 400;
      throw err;
    }

    const protocol = customOpts.protocol || creds.protocol || 'http';
    const port = customOpts.port || creds.port || (protocol === 'https' ? 4343 : 8080);
    const transport = protocol === 'https' ? https : http;

    const headers = {
      Accept: 'application/json',
      ...(customOpts.headers || {})
    };

    if (!customOpts.skipBasicAuth) {
      const basicToken = Buffer.from(`${creds.username || 'dev'}:${creds.apiKey.trim()}`).toString('base64');
      headers.Authorization = `Basic ${basicToken}`;
    }

    let payloadString = null;
    if (body !== null && body !== undefined) {
      payloadString = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payloadString, 'utf8');
    }

    const requestOptions = {
      hostname: creds.ip.trim(),
      port,
      path: endpointPath,
      method,
      headers,
      timeout: creds.timeoutMs || 5000,
      // Il LaMetric TIME utilizza un certificato TLS self-signed sulla porta locale 4343
      rejectUnauthorized: false
    };

    return new Promise((resolve, reject) => {
      const req = transport.request(requestOptions, (res) => {
        let rawData = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          rawData += chunk;
        });
        res.on('end', () => {
          let parsed = null;
          if (rawData && rawData.trim()) {
            try {
              parsed = JSON.parse(rawData);
            } catch {
              const parseErr = new Error(
                `Risposta non JSON dal dispositivo (HTTP ${res.statusCode}). Verifica che l'IP appartenga al LaMetric TIME e la porta sia ${port}.`
              );
              parseErr.code = 'UNEXPECTED_RESPONSE';
              parseErr.statusCode = 502;
              return reject(parseErr);
            }
          }

          if (res.statusCode === 401 || res.statusCode === 403) {
            const authErr = new Error(
              'Autenticazione rifiutata dal LaMetric (HTTP 401/403). Verifica che la Device API Key sia corretta per questo dispositivo.'
            );
            authErr.code = 'AUTH_FAILED';
            authErr.statusCode = 401;
            return reject(authErr);
          }

          if (res.statusCode < 200 || res.statusCode >= 300) {
            const apiMsg =
              parsed?.errors?.[0]?.message ||
              parsed?.message ||
              `Il dispositivo LaMetric ha restituito lo stato HTTP ${res.statusCode}.`;
            const httpErr = new Error(apiMsg);
            httpErr.code = 'LAMETRIC_API_ERROR';
            httpErr.statusCode = res.statusCode;
            httpErr.details = parsed;
            return reject(httpErr);
          }

          resolve(parsed || { ok: true });
        });
      });

      req.on('timeout', () => {
        req.destroy();
        const timeoutErr = new Error(
          `Timeout di connessione verso ${creds.ip}:${port} (${creds.timeoutMs} ms). Controlla che il LaMetric sia acceso e connesso alla stessa rete Wi-Fi.`
        );
        timeoutErr.code = 'DEVICE_TIMEOUT';
        timeoutErr.statusCode = 504;
        reject(timeoutErr);
      });

      req.on('error', (netErr) => {
        let friendly = `Impossibile raggiungere il LaMetric su ${creds.ip}:${port} (${netErr.code || netErr.message}).`;
        if (netErr.code === 'ECONNREFUSED') {
          friendly = `Connessione rifiutata da ${creds.ip}:${port}. Verifica la porta (8080 per HTTP, 4343 per HTTPS) e l'indirizzo IP.`;
        } else if (netErr.code === 'EHOSTUNREACH' || netErr.code === 'ENETUNREACH') {
          friendly = `Dispositivo ${creds.ip} non raggiungibile sulla rete locale. Assicurati che sia acceso e sulla stessa sottorete.`;
        }
        const err = new Error(friendly);
        err.code = netErr.code || 'DEVICE_OFFLINE';
        err.statusCode = 503;
        reject(err);
      });

      if (payloadString) {
        req.write(payloadString);
      }
      req.end();
    });
  }

  isDemo() {
    return storage.getInternalCredentials().demoMode;
  }

  async getDeviceStatus() {
    if (this.isDemo()) {
      logger.info('DISPOSITIVO', '[DEMO] Lettura stato completo dispositivo GET /api/v2/device');
      return { demoMode: true, data: demoState.getDevice() };
    }
    const data = await this._request('GET', '/api/v2/device');
    logger.info('DISPOSITIVO', 'Stato dispositivo letto con successo da GET /api/v2/device', {
      name: data.name,
      os_version: data.os_version,
      model: data.model
    });
    return { demoMode: false, data };
  }

  async getDisplay() {
    if (this.isDemo()) {
      return { demoMode: true, data: demoState.getDisplay() };
    }
    const data = await this._request('GET', '/api/v2/device/display');
    return { demoMode: false, data };
  }

  async updateDisplay({ brightness, brightness_mode }) {
    const payload = {};
    if (brightness !== undefined) {
      const b = Number(brightness);
      if (!Number.isInteger(b) || b < 0 || b > 100) {
        throw new Error('La luminosità (brightness) deve essere un intero compreso tra 0 e 100.');
      }
      payload.brightness = b;
    }
    if (brightness_mode !== undefined) {
      if (brightness_mode !== 'auto' && brightness_mode !== 'manual') {
        throw new Error('La modalità luminosità (brightness_mode) deve essere "auto" oppure "manual".');
      }
      payload.brightness_mode = brightness_mode;
    }

    if (this.isDemo()) {
      const res = demoState.updateDisplay(payload);
      logger.info('DISPOSITIVO', '[DEMO] Aggiornamento display PUT /api/v2/device/display', payload);
      return { demoMode: true, data: res };
    }

    const data = await this._request('PUT', '/api/v2/device/display', payload);
    logger.info('DISPOSITIVO', 'Impostazioni display aggiornate via PUT /api/v2/device/display', payload);
    return { demoMode: false, data };
  }

  async getAudio() {
    if (this.isDemo()) {
      return { demoMode: true, data: demoState.getAudio() };
    }
    const data = await this._request('GET', '/api/v2/device/audio');
    return { demoMode: false, data };
  }

  async updateAudio({ volume }) {
    const v = Number(volume);
    if (!Number.isInteger(v) || v < 0 || v > 100) {
      throw new Error('Il volume deve essere un numero intero compreso tra 0 e 100.');
    }
    const payload = { volume: v };

    if (this.isDemo()) {
      const res = demoState.updateAudio(payload);
      logger.info('DISPOSITIVO', '[DEMO] Aggiornamento volume PUT /api/v2/device/audio', payload);
      return { demoMode: true, data: res };
    }

    const data = await this._request('PUT', '/api/v2/device/audio', payload);
    logger.info('DISPOSITIVO', 'Volume aggiornato via PUT /api/v2/device/audio', payload);
    return { demoMode: false, data };
  }

  async getBluetooth() {
    if (this.isDemo()) {
      return { demoMode: true, data: demoState.getBluetooth() };
    }
    const data = await this._request('GET', '/api/v2/device/bluetooth');
    return { demoMode: false, data };
  }

  async updateBluetooth({ active, name }) {
    const payload = {};
    if (typeof active === 'boolean') payload.active = active;
    if (typeof name === 'string' && name.trim()) {
      payload.name = name.trim().slice(0, 32);
    }

    if (this.isDemo()) {
      const res = demoState.updateBluetooth(payload);
      logger.info('DISPOSITIVO', '[DEMO] Aggiornamento Bluetooth PUT /api/v2/device/bluetooth', payload);
      return { demoMode: true, data: res };
    }

    const data = await this._request('PUT', '/api/v2/device/bluetooth', payload);
    logger.info('DISPOSITIVO', 'Impostazioni Bluetooth aggiornate via PUT /api/v2/device/bluetooth', payload);
    return { demoMode: false, data };
  }

  async getWifi() {
    if (this.isDemo()) {
      return { demoMode: true, data: demoState.getWifi() };
    }
    const data = await this._request('GET', '/api/v2/device/wifi');
    return { demoMode: false, data };
  }

  async getNotifications() {
    if (this.isDemo()) {
      return {
        demoMode: true,
        data: {
          queue: demoState.getNotifications(),
          current: demoState.getCurrentNotification()
        }
      };
    }
    const [queue, current] = await Promise.all([
      this._request('GET', '/api/v2/device/notifications'),
      this._request('GET', '/api/v2/device/notifications/current').catch(() => ({}))
    ]);
    return {
      demoMode: false,
      data: {
        queue: Array.isArray(queue) ? queue : [],
        current: current || {}
      }
    };
  }

  async sendNotification(rawPayload) {
    const validated = validateNotificationPayload(rawPayload);

    if (this.isDemo()) {
      const res = demoState.createNotification(validated);
      logger.info('NOTIFICHE', '[DEMO] Notifica inviata a POST /api/v2/device/notifications', validated);
      return { demoMode: true, data: res, sentPayload: validated };
    }

    const data = await this._request('POST', '/api/v2/device/notifications', validated);
    logger.info('NOTIFICHE', 'Notifica inviata a POST /api/v2/device/notifications', {
      id: data?.success?.id,
      priority: validated.priority,
      cycles: validated.model.cycles
    });
    return { demoMode: false, data, sentPayload: validated };
  }

  async deleteNotification(id) {
    const cleanId = encodeURIComponent(String(id).trim());
    if (!cleanId) {
      throw new Error('ID notifica non valido.');
    }

    if (this.isDemo()) {
      const res = demoState.deleteNotification(cleanId);
      logger.info('NOTIFICHE', `[DEMO] Rimozione notifica DELETE /api/v2/device/notifications/${cleanId}`);
      return { demoMode: true, data: res };
    }

    const data = await this._request('DELETE', `/api/v2/device/notifications/${cleanId}`);
    logger.info('NOTIFICHE', `Notifica ${cleanId} rimossa via DELETE /api/v2/device/notifications/${cleanId}`);
    return { demoMode: false, data };
  }

  async getApps() {
    if (this.isDemo()) {
      return { demoMode: true, data: demoState.getApps() };
    }
    const data = await this._request('GET', '/api/v2/device/apps');
    return { demoMode: false, data };
  }

  async switchApp(direction) {
    const dir = direction === 'prev' ? 'prev' : 'next';
    if (this.isDemo()) {
      const res = dir === 'prev' ? demoState.switchPrevApp() : demoState.switchNextApp();
      logger.info('APP', `[DEMO] Passaggio all'app ${dir === 'prev' ? 'precedente' : 'successiva'} PUT /api/v2/device/apps/${dir}`);
      return { demoMode: true, data: res };
    }
    const data = await this._request('PUT', `/api/v2/device/apps/${dir}`);
    logger.info('APP', `Passaggio all'app ${dir === 'prev' ? 'precedente' : 'successiva'} eseguito`);
    return { demoMode: false, data };
  }

  async activateWidget(packageName, widgetId) {
    const pkg = encodeURIComponent(String(packageName).trim());
    const wid = encodeURIComponent(String(widgetId).trim());
    if (!pkg || !wid) {
      throw new Error('Package e Widget ID sono obbligatori.');
    }

    if (this.isDemo()) {
      const res = demoState.activateWidget(packageName, widgetId);
      if (!res) throw new Error('App o widget non trovato nello stato Demo.');
      logger.info('APP', `[DEMO] Widget attivato PUT /api/v2/device/apps/${pkg}/widgets/${wid}/activate`);
      return { demoMode: true, data: res };
    }

    const data = await this._request('PUT', `/api/v2/device/apps/${pkg}/widgets/${wid}/activate`);
    logger.info('APP', `Widget ${packageName}/${widgetId} portato in primo piano`);
    return { demoMode: false, data };
  }

  async executeAppAction(packageName, widgetId, { id, params = {}, activate = true }) {
    const pkg = encodeURIComponent(String(packageName).trim());
    const wid = encodeURIComponent(String(widgetId).trim());
    if (!pkg || !wid || !id) {
      throw new Error('Package, Widget ID e ID azione sono obbligatori.');
    }

    const body = {
      id: String(id).trim(),
      params: params && typeof params === 'object' ? params : {},
      activate: Boolean(activate)
    };

    if (this.isDemo()) {
      const res = demoState.executeAppAction(packageName, widgetId, body);
      if (!res) throw new Error(`App ${packageName} o widget ${widgetId} non trovato.`);
      logger.info('APP', `[DEMO] Azione ${body.id} eseguita su ${packageName}`, body);
      return { demoMode: true, data: res };
    }

    const data = await this._request('POST', `/api/v2/device/apps/${pkg}/widgets/${wid}/actions`, body);
    logger.info('APP', `Azione ${body.id} inviata a ${packageName}`, body);
    return { demoMode: false, data };
  }

  /**
   * Invia un aggiornamento diretto a un'app indicatore in modalità Local Push:
   * POST https://<ip>:4343/api/v1/dev/widget/update/<package>/<widget_id>
   * con header X-Access-Token.
   */
  async pushToIndicatorWidget(framesPayload) {
    const creds = storage.getInternalCredentials();
    const { packageName, widgetId, accessToken } = creds.indicatorApp;

    if (!packageName || !widgetId) {
      throw new Error('Configura prima il Package Name e il Widget ID della tua Indicator App.');
    }

    if (this.isDemo()) {
      logger.info(
        'MY_DATA_DIY',
        `[DEMO] Simulazione Local Push POST /api/v1/dev/widget/update/${packageName}/${widgetId}`,
        framesPayload
      );
      return {
        demoMode: true,
        data: {
          status: 'simulated_ok',
          endpoint: `/api/v1/dev/widget/update/${packageName}/${widgetId}`
        }
      };
    }

    if (!accessToken || !accessToken.trim()) {
      throw new Error('X-Access-Token mancante per l’aggiornamento Local Push dell’Indicator App.');
    }

    const pkg = encodeURIComponent(packageName.trim());
    const wid = encodeURIComponent(widgetId.trim());
    const endpoint = `/api/v1/dev/widget/update/${pkg}/${wid}`;

    const data = await this._request('POST', endpoint, framesPayload, {
      protocol: 'https',
      port: 4343,
      skipBasicAuth: true,
      headers: {
        'X-Access-Token': accessToken.trim(),
        'Cache-Control': 'no-cache'
      }
    });

    logger.info('MY_DATA_DIY', `Dati inviati in Local Push a ${endpoint}`);
    return { demoMode: false, data };
  }
}

module.exports = {
  lametricClient: new LaMetricClient(),
  validateNotificationPayload,
  isValidLocalIp
};
