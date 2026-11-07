const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const LOG_FILE = path.join(DATA_DIR, 'logs.json');
const MAX_LOGS = 300;

const SENSITIVE_FIELD_REGEX = /(api[-_]?key|password|token|secret|authorization|x-access-token|credential|auth)/i;
const AUTH_HEADER_VALUE_REGEX = /(Basic|Bearer)\s+[A-Za-z0-9._~+/-]+=*/gi;

class SafeLogger {
  constructor() {
    this.logs = [];
    this.knownSecrets = new Set();
    this._ensureDataDir();
    this._loadFromDisk();
  }

  _ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  _loadFromDisk() {
    try {
      if (fs.existsSync(LOG_FILE)) {
        const raw = fs.readFileSync(LOG_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.logs = parsed.slice(0, MAX_LOGS);
        }
      }
    } catch {
      this.logs = [];
    }
  }

  _saveToDisk() {
    try {
      this._ensureDataDir();
      fs.writeFileSync(LOG_FILE, JSON.stringify(this.logs, null, 2), 'utf8');
    } catch {
      // Ignora errori di scrittura disco in ambienti sola-lettura
    }
  }

  /**
   * Registra un valore segreto noto per garantirne l'oscuramento anche se compare dentro stringhe libere.
   */
  registerSecret(secretValue) {
    if (typeof secretValue === 'string' && secretValue.trim().length >= 4) {
      this.knownSecrets.add(secretValue.trim());
    }
  }

  /**
   * Sanitizza ricorsivamente stringhe, oggetti e array rimuovendo qualsiasi password, API key o token.
   */
  sanitize(value) {
    if (value === null || value === undefined) {
      return value;
    }

    if (typeof value === 'string') {
      let cleaned = value.replace(AUTH_HEADER_VALUE_REGEX, '$1 [REDATTO]');
      cleaned = cleaned.replace(/(dev:)[^\s@"'&]+/gi, '$1[REDATTO]');
      for (const secret of this.knownSecrets) {
        if (secret && cleaned.includes(secret)) {
          cleaned = cleaned.split(secret).join('[REDATTO]');
        }
      }
      return cleaned;
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.sanitize(item));
    }

    if (typeof value === 'object') {
      const result = {};
      for (const [k, v] of Object.entries(value)) {
        if (SENSITIVE_FIELD_REGEX.test(k)) {
          result[k] = v ? '[REDATTO]' : '';
        } else {
          result[k] = this.sanitize(v);
        }
      }
      return result;
    }

    return value;
  }

  log(level, category, message, details = null) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level: String(level || 'INFO').toUpperCase(),
      category: String(category || 'SISTEMA').toUpperCase(),
      message: this.sanitize(String(message || '')),
      details: details ? this.sanitize(details) : null
    };

    this.logs.unshift(entry);
    if (this.logs.length > MAX_LOGS) {
      this.logs.length = MAX_LOGS;
    }
    this._saveToDisk();
    return entry;
  }

  info(category, message, details = null) {
    return this.log('INFO', category, message, details);
  }

  warn(category, message, details = null) {
    return this.log('WARN', category, message, details);
  }

  error(category, message, details = null) {
    return this.log('ERROR', category, message, details);
  }

  getLogs({ level, category, limit = 100 } = {}) {
    let filtered = this.logs;
    if (level && level !== 'ALL') {
      filtered = filtered.filter((item) => item.level === level.toUpperCase());
    }
    if (category && category !== 'ALL') {
      filtered = filtered.filter((item) => item.category === category.toUpperCase());
    }
    return filtered.slice(0, Math.min(Number(limit) || 100, MAX_LOGS));
  }

  clear() {
    this.logs = [];
    this._saveToDisk();
  }
}

module.exports = new SafeLogger();
