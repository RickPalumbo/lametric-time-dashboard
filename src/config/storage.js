const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const logger = require('../services/logger');

const ROOT_DIR = path.join(__dirname, '..', '..');
const ENV_FILE = path.join(ROOT_DIR, '.env');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const SECRETS_FILE = path.join(DATA_DIR, 'secrets.enc.json');
const KEY_FILE = path.join(DATA_DIR, 'secret.key');

/**
 * Carica il file .env se presente senza sovrascrivere variabili già definite nell'ambiente.
 */
function loadDotEnv() {
  if (!fs.existsSync(ENV_FILE)) return;
  try {
    const content = fs.readFileSync(ENV_FILE, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    logger.warn('SISTEMA', 'Impossibile leggere il file .env', { error: err.message });
  }
}

loadDotEnv();

function maskSecret(secret) {
  if (!secret || typeof secret !== 'string') return '';
  const trimmed = secret.trim();
  if (trimmed.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(12, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

class ConfigStorage {
  constructor() {
    this._ensureDataDir();
    this.encryptionKey = this._getOrCreateEncryptionKey();

    this.config = {
      ip: process.env.LAMETRIC_IP || '',
      protocol: process.env.LAMETRIC_PROTOCOL === 'https' ? 'https' : 'http',
      port: Number(process.env.LAMETRIC_PORT) || (process.env.LAMETRIC_PROTOCOL === 'https' ? 4343 : 8080),
      username: process.env.LAMETRIC_USER || 'dev',
      timeoutMs: Number(process.env.LAMETRIC_TIMEOUT_MS) || 5000,
      demoMode: process.env.DEMO_MODE !== undefined ? process.env.DEMO_MODE === 'true' : true,
      persistSecrets: true,
      indicatorApp: {
        packageName: '',
        widgetId: '1',
        autoPushIntervalSec: 0
      },
      integrations: {
        zapier: {
          enabled: process.env.ZAPIER_ENABLED === 'true',
          forwardEvents: false
        },
        homeAssistant: {
          enabled: process.env.HA_ENABLED === 'true',
          baseUrl: process.env.HA_BASE_URL || '',
          entityId: ''
        }
      }
    };

    this.secrets = {
      apiKey: process.env.LAMETRIC_API_KEY || '',
      indicatorAccessToken: '',
      zapierWebhookUrl: process.env.ZAPIER_WEBHOOK_URL || '',
      zapierIncomingToken: process.env.ZAPIER_INCOMING_TOKEN || '',
      haAccessToken: process.env.HA_ACCESS_TOKEN || '',
      haWebhookId: process.env.HA_WEBHOOK_ID || ''
    };

    this._loadConfig();
    this._loadSecrets();
    this._registerAllSecretsInLogger();
  }

  _ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  _getOrCreateEncryptionKey() {
    const envSecret = process.env.LOCAL_ENCRYPTION_SECRET;
    if (envSecret && envSecret.trim().length >= 16) {
      return crypto.createHash('sha256').update(envSecret.trim()).digest();
    }
    try {
      if (fs.existsSync(KEY_FILE)) {
        const hex = fs.readFileSync(KEY_FILE, 'utf8').trim();
        if (hex.length === 64) {
          return Buffer.from(hex, 'hex');
        }
      }
      const newKey = crypto.randomBytes(32);
      fs.writeFileSync(KEY_FILE, newKey.toString('hex'), { encoding: 'utf8', mode: 0o600 });
      return newKey;
    } catch {
      return crypto.randomBytes(32);
    }
  }

  _encryptObject(obj) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const plaintext = JSON.stringify(obj);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      algorithm: 'aes-256-gcm',
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      ciphertext: encrypted.toString('hex')
    };
  }

  _decryptObject(payload) {
    if (!payload || !payload.iv || !payload.authTag || !payload.ciphertext) {
      return null;
    }
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      Buffer.from(payload.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(payload.authTag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, 'hex')),
      decipher.final()
    ]);
    return JSON.parse(decrypted.toString('utf8'));
  }

  _loadConfig() {
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
        this.config = {
          ...this.config,
          ...saved,
          indicatorApp: { ...this.config.indicatorApp, ...(saved.indicatorApp || {}) },
          integrations: {
            zapier: { ...this.config.integrations.zapier, ...(saved.integrations?.zapier || {}) },
            homeAssistant: {
              ...this.config.integrations.homeAssistant,
              ...(saved.integrations?.homeAssistant || {})
            }
          }
        };
      }
    } catch (err) {
      logger.warn('SISTEMA', 'Impossibile leggere data/config.json, uso valori predefiniti', {
        error: err.message
      });
    }
  }

  _saveConfig() {
    try {
      this._ensureDataDir();
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(this.config, null, 2), 'utf8');
    } catch (err) {
      logger.error('SISTEMA', 'Errore nel salvataggio della configurazione', { error: err.message });
    }
  }

  _loadSecrets() {
    try {
      if (fs.existsSync(SECRETS_FILE)) {
        const raw = JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8'));
        const decrypted = this._decryptObject(raw);
        if (decrypted && typeof decrypted === 'object') {
          this.secrets = {
            ...this.secrets,
            ...decrypted,
            // Le variabili d'ambiente esplicite hanno priorità se presenti
            apiKey: process.env.LAMETRIC_API_KEY || decrypted.apiKey || '',
            zapierWebhookUrl: process.env.ZAPIER_WEBHOOK_URL || decrypted.zapierWebhookUrl || '',
            zapierIncomingToken: process.env.ZAPIER_INCOMING_TOKEN || decrypted.zapierIncomingToken || '',
            haAccessToken: process.env.HA_ACCESS_TOKEN || decrypted.haAccessToken || '',
            haWebhookId: process.env.HA_WEBHOOK_ID || decrypted.haWebhookId || ''
          };
        }
      }
    } catch (err) {
      logger.warn('SICUREZZA', 'Archivio credenziali cifrato non leggibile o chiave cambiata', {
        error: err.message
      });
    }
  }

  _saveSecrets() {
    if (!this.config.persistSecrets) {
      try {
        if (fs.existsSync(SECRETS_FILE)) {
          fs.unlinkSync(SECRETS_FILE);
        }
      } catch {
        // Ignora
      }
      return;
    }
    try {
      this._ensureDataDir();
      const encrypted = this._encryptObject(this.secrets);
      fs.writeFileSync(SECRETS_FILE, JSON.stringify(encrypted, null, 2), {
        encoding: 'utf8',
        mode: 0o600
      });
    } catch (err) {
      logger.error('SICUREZZA', 'Impossibile salvare archivio credenziali cifrato', {
        error: err.message
      });
    }
  }

  _registerAllSecretsInLogger() {
    Object.values(this.secrets).forEach((val) => {
      if (val) logger.registerSecret(val);
    });
  }

  _syncWithEnv() {
    loadDotEnv();
    if (!this.secrets.apiKey && process.env.LAMETRIC_API_KEY) {
      this.secrets.apiKey = process.env.LAMETRIC_API_KEY.trim();
      logger.registerSecret(this.secrets.apiKey);
    }
    if (!this.config.ip && process.env.LAMETRIC_IP) {
      this.config.ip = process.env.LAMETRIC_IP.trim();
    }
  }

  getPublicConfig() {
    this._syncWithEnv();
    return {
      ip: this.config.ip,
      protocol: this.config.protocol,
      port: this.config.port,
      username: this.config.username,
      timeoutMs: this.config.timeoutMs,
      demoMode: Boolean(this.config.demoMode),
      persistSecrets: Boolean(this.config.persistSecrets),
      hasApiKey: Boolean(this.secrets.apiKey && this.secrets.apiKey.trim()),
      apiKeyMasked: maskSecret(this.secrets.apiKey),
      apiKeySource: process.env.LAMETRIC_API_KEY
        ? 'env'
        : this.secrets.apiKey
          ? this.config.persistSecrets
            ? 'encrypted_store'
            : 'memory_session'
          : 'none',
      indicatorApp: {
        packageName: this.config.indicatorApp.packageName,
        widgetId: this.config.indicatorApp.widgetId,
        autoPushIntervalSec: this.config.indicatorApp.autoPushIntervalSec,
        hasAccessToken: Boolean(this.secrets.indicatorAccessToken),
        accessTokenMasked: maskSecret(this.secrets.indicatorAccessToken)
      },
      integrations: {
        zapier: {
          enabled: Boolean(this.config.integrations.zapier.enabled),
          forwardEvents: Boolean(this.config.integrations.zapier.forwardEvents),
          hasWebhookUrl: Boolean(this.secrets.zapierWebhookUrl),
          webhookUrlMasked: maskSecret(this.secrets.zapierWebhookUrl),
          hasIncomingToken: Boolean(this.secrets.zapierIncomingToken),
          incomingTokenMasked: maskSecret(this.secrets.zapierIncomingToken)
        },
        homeAssistant: {
          enabled: Boolean(this.config.integrations.homeAssistant.enabled),
          baseUrl: this.config.integrations.homeAssistant.baseUrl,
          entityId: this.config.integrations.homeAssistant.entityId,
          hasAccessToken: Boolean(this.secrets.haAccessToken),
          accessTokenMasked: maskSecret(this.secrets.haAccessToken),
          hasWebhookId: Boolean(this.secrets.haWebhookId),
          webhookIdMasked: maskSecret(this.secrets.haWebhookId)
        }
      }
    };
  }

  updateConnectionConfig({ ip, protocol, port, timeoutMs, demoMode, persistSecrets, apiKey, clearApiKey }) {
    if (ip !== undefined) {
      this.config.ip = String(ip).trim();
    }
    if (protocol === 'http' || protocol === 'https') {
      this.config.protocol = protocol;
    }
    if (port !== undefined) {
      const p = Number(port);
      if (Number.isInteger(p) && p >= 1 && p <= 65535) {
        this.config.port = p;
      }
    }
    if (timeoutMs !== undefined) {
      const t = Number(timeoutMs);
      if (Number.isInteger(t) && t >= 1000 && t <= 30000) {
        this.config.timeoutMs = t;
      }
    }
    if (typeof demoMode === 'boolean') {
      this.config.demoMode = demoMode;
    }
    if (typeof persistSecrets === 'boolean') {
      this.config.persistSecrets = persistSecrets;
    }
    if (clearApiKey === true) {
      this.secrets.apiKey = '';
    } else if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
      this.secrets.apiKey = apiKey.trim();
      logger.registerSecret(this.secrets.apiKey);
    }

    this._saveConfig();
    this._saveSecrets();
    return this.getPublicConfig();
  }

  updateIndicatorConfig({ packageName, widgetId, autoPushIntervalSec, accessToken, clearToken }) {
    if (packageName !== undefined) {
      this.config.indicatorApp.packageName = String(packageName).trim();
    }
    if (widgetId !== undefined) {
      this.config.indicatorApp.widgetId = String(widgetId).trim() || '1';
    }
    if (autoPushIntervalSec !== undefined) {
      const sec = Number(autoPushIntervalSec);
      this.config.indicatorApp.autoPushIntervalSec = Number.isFinite(sec) && sec >= 0 ? sec : 0;
    }
    if (clearToken === true) {
      this.secrets.indicatorAccessToken = '';
    } else if (typeof accessToken === 'string' && accessToken.trim().length > 0) {
      this.secrets.indicatorAccessToken = accessToken.trim();
      logger.registerSecret(this.secrets.indicatorAccessToken);
    }

    this._saveConfig();
    this._saveSecrets();
    return this.getPublicConfig();
  }

  updateIntegrationsConfig({ zapier, homeAssistant }) {
    if (zapier && typeof zapier === 'object') {
      if (typeof zapier.enabled === 'boolean') {
        this.config.integrations.zapier.enabled = zapier.enabled;
      }
      if (typeof zapier.forwardEvents === 'boolean') {
        this.config.integrations.zapier.forwardEvents = zapier.forwardEvents;
      }
      if (zapier.clearSecrets === true) {
        this.secrets.zapierWebhookUrl = '';
        this.secrets.zapierIncomingToken = '';
      } else {
        if (typeof zapier.webhookUrl === 'string' && zapier.webhookUrl.trim()) {
          this.secrets.zapierWebhookUrl = zapier.webhookUrl.trim();
          logger.registerSecret(this.secrets.zapierWebhookUrl);
        }
        if (typeof zapier.incomingToken === 'string' && zapier.incomingToken.trim()) {
          this.secrets.zapierIncomingToken = zapier.incomingToken.trim();
          logger.registerSecret(this.secrets.zapierIncomingToken);
        }
      }
    }

    if (homeAssistant && typeof homeAssistant === 'object') {
      if (typeof homeAssistant.enabled === 'boolean') {
        this.config.integrations.homeAssistant.enabled = homeAssistant.enabled;
      }
      if (homeAssistant.baseUrl !== undefined) {
        this.config.integrations.homeAssistant.baseUrl = String(homeAssistant.baseUrl).trim().replace(/\/+$/, '');
      }
      if (homeAssistant.entityId !== undefined) {
        this.config.integrations.homeAssistant.entityId = String(homeAssistant.entityId).trim();
      }
      if (homeAssistant.clearSecrets === true) {
        this.secrets.haAccessToken = '';
        this.secrets.haWebhookId = '';
      } else {
        if (typeof homeAssistant.accessToken === 'string' && homeAssistant.accessToken.trim()) {
          this.secrets.haAccessToken = homeAssistant.accessToken.trim();
          logger.registerSecret(this.secrets.haAccessToken);
        }
        if (typeof homeAssistant.webhookId === 'string' && homeAssistant.webhookId.trim()) {
          this.secrets.haWebhookId = homeAssistant.webhookId.trim();
          logger.registerSecret(this.secrets.haWebhookId);
        }
      }
    }

    this._saveConfig();
    this._saveSecrets();
    return this.getPublicConfig();
  }

  getInternalCredentials() {
    this._syncWithEnv();
    return {
      ip: this.config.ip,
      protocol: this.config.protocol,
      port: this.config.port,
      username: this.config.username || 'dev',
      apiKey: this.secrets.apiKey,
      timeoutMs: this.config.timeoutMs,
      demoMode: Boolean(this.config.demoMode),
      indicatorApp: {
        ...this.config.indicatorApp,
        accessToken: this.secrets.indicatorAccessToken
      },
      integrations: {
        zapier: {
          ...this.config.integrations.zapier,
          webhookUrl: this.secrets.zapierWebhookUrl,
          incomingToken: this.secrets.zapierIncomingToken
        },
        homeAssistant: {
          ...this.config.integrations.homeAssistant,
          accessToken: this.secrets.haAccessToken,
          webhookId: this.secrets.haWebhookId
        }
      }
    };
  }
}

module.exports = new ConfigStorage();
