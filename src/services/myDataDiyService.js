const fs = require('fs');
const path = require('path');
const os = require('os');
const logger = require('./logger');
const antigravityService = require('../integrations/antigravity');
const etfService = require('../integrations/etfService');
const microsoftTodoService = require('../integrations/microsoftTodo');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const MYDATA_FILE = path.join(DATA_DIR, 'mydata.json');

/**
 * Convalida e normalizza un payload My Data DIY secondo la specifica ufficiale:
 * {
 *   "frames": [
 *     { "icon": "data:image/png;base64,...", "goalData": { "start": 0, "current": 70, "end": 100, "unit": "%" }, "duration": 5000 },
 *     { "icon": "data:image/png;base64,...", "text": "OGGI 625k", "duration": 4500 },
 *     { "icon": "i34", "text": "TOT 19.9M", "duration": 4500 }
 *   ]
 * }
 */
function validateMyDataFrames(framesInput) {
  if (!Array.isArray(framesInput) || framesInput.length === 0 || framesInput.length > 20) {
    throw new Error('My Data DIY richiede un array "frames" contenente da 1 a 20 elementi.');
  }

  return framesInput.map((frame, idx) => {
    if (!frame || typeof frame !== 'object') {
      throw new Error(`Frame #${idx + 1} non valido.`);
    }

    const out = {};

    if (frame.icon !== undefined && String(frame.icon).trim() !== '') {
      out.icon = String(frame.icon).trim();
    }

    if (frame.goalData && typeof frame.goalData === 'object') {
      const start = Number(frame.goalData.start ?? 0);
      const rawCurrent = frame.goalData.current;
      const isDynamicPlaceholder =
        typeof rawCurrent === 'string' && rawCurrent.trim().startsWith('{{') && rawCurrent.trim().endsWith('}}');
      const current = isDynamicPlaceholder ? rawCurrent.trim() : Number(rawCurrent ?? 0);
      const end = Number(frame.goalData.end ?? 100);

      if (Number.isNaN(start) || (!isDynamicPlaceholder && Number.isNaN(current)) || Number.isNaN(end)) {
        throw new Error(`Il frame #${idx + 1} ha valori goalData non numerici.`);
      }
      out.goalData = {
        start,
        current,
        end,
        unit: String(frame.goalData.unit || '%').slice(0, 8)
      };
    } else if (Array.isArray(frame.chartData) && frame.chartData.length > 0) {
      const nums = frame.chartData.map(Number).filter((n) => Number.isFinite(n));
      if (nums.length < 2) {
        throw new Error(`Il frame #${idx + 1} con chartData richiede almeno 2 numeri.`);
      }
      out.chartData = nums.slice(0, 37).map((n) => Math.round(n));
    } else {
      out.text = String(frame.text ?? '').trim().slice(0, 180);
      if (!out.text && !out.icon) {
        throw new Error(`Il frame #${idx + 1} deve avere almeno un testo ("text") o un'icona ("icon").`);
      }
    }

    if (frame.duration !== undefined && frame.duration !== null && frame.duration !== '') {
      const dur = Number(frame.duration);
      if (!Number.isInteger(dur) || dur < 500 || dur > 30000) {
        throw new Error(`La durata ("duration") del frame #${idx + 1} deve essere tra 500 e 30000 ms (consigliato 1000-10000 ms).`);
      }
      out.duration = dur;
    }

    return out;
  });
}

class MyDataDiyService {
  constructor() {
    this.state = {
      enableDynamicPlaceholders: true,
      recommendedPollIntervalSec: 30,
      externalVariables: {
        ha_state: 'N/D',
        custom_val: 'OK'
      },
      frames: [
        {
          icon: '{{antigravity_ring_icon}}',
          goalData: {
            start: 0,
            current: '{{antigravity_remaining_num}}',
            end: 100,
            unit: '%'
          },
          duration: 5000
        },
        {
          icon: '{{antigravity_ring_icon}}',
          text: 'OGGI {{antigravity_today}}',
          duration: 4500
        },
        {
          icon: 'i34',
          text: 'TOT {{antigravity_total}}',
          duration: 4500
        },
        {
          icon: '{{vnga60_icon}}',
          text: '{{vnga60_full}}',
          duration: 5000
        }
      ],
      stats: {
        pollCount: 0,
        lastPollAt: null,
        lastPollIp: null
      }
    };

    this._load();
  }

  _load() {
    try {
      if (fs.existsSync(MYDATA_FILE)) {
        const saved = JSON.parse(fs.readFileSync(MYDATA_FILE, 'utf8'));
        if (saved && Array.isArray(saved.frames) && saved.frames.length > 0) {
          this.state = {
            ...this.state,
            ...saved,
            stats: this.state.stats
          };
        }
      }
    } catch (err) {
      logger.warn('MY_DATA_DIY', 'Impossibile caricare data/mydata.json, uso configurazione predefinita', {
        error: err.message
      });
    }
  }

  _save() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const toSave = {
        enableDynamicPlaceholders: this.state.enableDynamicPlaceholders,
        recommendedPollIntervalSec: this.state.recommendedPollIntervalSec,
        externalVariables: this.state.externalVariables,
        frames: this.state.frames
      };
      fs.writeFileSync(MYDATA_FILE, JSON.stringify(toSave, null, 2), 'utf8');
    } catch (err) {
      logger.error('MY_DATA_DIY', 'Errore nel salvataggio di data/mydata.json', { error: err.message });
    }
  }

  setExternalVariable(key, value) {
    this.state.externalVariables[key] = String(value ?? '');
    this._save();
  }

  _resolvePlaceholders(text, agyMetrics = null) {
    if (!this.state.enableDynamicPlaceholders || typeof text !== 'string') {
      return text;
    }
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const ora = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const data = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
    const uptimeMin = Math.floor(process.uptime() / 60);

    const agy = agyMetrics || antigravityService.getMetrics();
    const etf = etfService.getQuoteSync();
    const todo = /\{\{todo_/i.test(text) ? microsoftTodoService.getTasksSummary() : null;

    return text
      .replace(/\{\{antigravity_ring_icon\}\}/gi, agy?.ringIconDataUri || 'a3389')
      .replace(/\{\{antigravity_remaining\}\}/gi, agy?.formatted?.percentRemaining || '100%')
      .replace(/\{\{antigravity_used\}\}/gi, agy?.formatted?.percentUsed || '0%')
      .replace(/\{\{antigravity_tokens\}\}/gi, agy?.formatted?.displayShort || 'AGY: 0')
      .replace(/\{\{antigravity_total_tok\}\}/gi, agy?.formatted?.totalWithUnit || '0 TOK')
      .replace(/\{\{antigravity_session\}\}/gi, agy?.formatted?.session || '0')
      .replace(/\{\{antigravity_today\}\}/gi, agy?.formatted?.today || '0')
      .replace(/\{\{antigravity_total\}\}/gi, agy?.formatted?.total || '0')
      .replace(/\{\{antigravity_total_raw\}\}/gi, (agy?.totalTokens || 0).toLocaleString('it-IT'))
      .replace(/\{\{vnga60_icon\}\}/gi, etf?.iconDataUri || 'i34')
      .replace(/\{\{vnga60_price\}\}/gi, etf?.formatted?.price || '36.90 EUR')
      .replace(/\{\{vnga60_change\}\}/gi, etf?.formatted?.changePct || '0.0%')
      .replace(/\{\{vnga60_full\}\}/gi, etf?.formatted?.displayLaMetric || 'VNGA60 36.90E')
      .replace(/\{\{todo_today\}\}/gi, todo?.formatted?.todayText || 'OGGI: 0')
      .replace(/\{\{todo_upcoming\}\}/gi, todo?.formatted?.upcomingText || 'PROSSIMI: 0')
      .replace(/\{\{todo_count\}\}/gi, String(todo?.todayTasks?.length ?? 0))
      .replace(/\{\{ora\}\}/gi, ora)
      .replace(/\{\{data\}\}/gi, data)
      .replace(/\{\{hostname\}\}/gi, os.hostname())
      .replace(/\{\{uptime_min\}\}/gi, `${uptimeMin}m`)
      .replace(/\{\{ha_state\}\}/gi, this.state.externalVariables.ha_state || 'N/D')
      .replace(/\{\{custom_val\}\}/gi, this.state.externalVariables.custom_val || '');
  }

  /**
   * Genera il payload JSON ufficiale per l'app My Data DIY:
   * { "frames": [ ... ] }
   */
  getOfficialFeedPayload(recordPollFromIp = null) {
    this._load();
    if (recordPollFromIp) {
      this.state.stats.pollCount += 1;
      this.state.stats.lastPollAt = new Date().toISOString();
      this.state.stats.lastPollIp = recordPollFromIp;
    }

    const agy = antigravityService.getMetrics();

    const renderedFrames = this.state.frames.map((frame) => {
      const copy = { ...frame };
      if (typeof copy.icon === 'string') {
        copy.icon = this._resolvePlaceholders(copy.icon, agy);
      }
      if (typeof copy.text === 'string') {
        copy.text = this._resolvePlaceholders(copy.text, agy);
      }
      if (copy.goalData && typeof copy.goalData === 'object') {
        const gd = { ...copy.goalData };
        if (typeof gd.current === 'string') {
          if (/antigravity_remaining_num/i.test(gd.current)) {
            gd.current = Number(agy?.percentRemaining ?? 100);
          } else if (/antigravity_used_num/i.test(gd.current)) {
            gd.current = Number(agy?.percentUsed ?? 0);
          } else {
            gd.current = Number(gd.current) || 0;
          }
        }
        copy.goalData = gd;
      }
      return copy;
    });

    return {
      frames: renderedFrames
    };
  }

  getConfigAndStats(port = 3000, targetDeviceIp = '') {
    const lanInfo = this.getLocalLanInfo(port, targetDeviceIp);
    const lanIps = lanInfo.map((i) => i.ip);
    const feedUrls = lanInfo.map((i) => i.url);

    return {
      enableDynamicPlaceholders: this.state.enableDynamicPlaceholders,
      recommendedPollIntervalSec: this.state.recommendedPollIntervalSec,
      externalVariables: this.state.externalVariables,
      frames: this.state.frames,
      renderedPreview: this.getOfficialFeedPayload(null),
      stats: this.state.stats,
      lanIps,
      feedUrls,
      lanInfo
    };
  }

  updateConfig({ frames, enableDynamicPlaceholders, recommendedPollIntervalSec, custom_val }) {
    if (frames !== undefined) {
      this.state.frames = validateMyDataFrames(frames);
    }
    if (typeof enableDynamicPlaceholders === 'boolean') {
      this.state.enableDynamicPlaceholders = enableDynamicPlaceholders;
    }
    if (recommendedPollIntervalSec !== undefined) {
      const sec = Number(recommendedPollIntervalSec);
      if (Number.isInteger(sec) && sec >= 5 && sec <= 86400) {
        this.state.recommendedPollIntervalSec = sec;
      }
    }
    if (custom_val !== undefined) {
      this.state.externalVariables.custom_val = String(custom_val).slice(0, 80);
    }

    this._save();
    logger.info('MY_DATA_DIY', 'Configurazione frame My Data DIY aggiornata', {
      framesCount: this.state.frames.length,
      enableDynamicPlaceholders: this.state.enableDynamicPlaceholders
    });
    return this.state;
  }

  getLocalLanInfo(port = 3000, targetDeviceIp = '') {
    const interfaces = os.networkInterfaces();
    const result = [];

    let targetSubnet = '';
    if (targetDeviceIp && typeof targetDeviceIp === 'string') {
      const parts = targetDeviceIp.trim().split('.');
      if (parts.length === 4) {
        targetSubnet = parts.slice(0, 3).join('.');
      }
    }

    for (const [ifaceName, addrs] of Object.entries(interfaces)) {
      if (!Array.isArray(addrs)) continue;
      for (const addr of addrs) {
        if (addr.family === 'IPv4' && !addr.internal) {
          const ip = addr.address;
          const url = `http://${ip}:${port}/api/mydata/feed.json`;
          const isVirtual =
            ifaceName.toLowerCase().includes('virtual') ||
            ifaceName.toLowerCase().includes('tailscale') ||
            ifaceName.toLowerCase().includes('vbox') ||
            ip.startsWith('169.254.');

          const matchesTargetSubnet = targetSubnet && ip.startsWith(targetSubnet);
          const isWifiOrLan =
            ifaceName.toLowerCase().includes('wi-fi') ||
            ifaceName.toLowerCase().includes('wireless') ||
            ifaceName.toLowerCase().includes('ethernet');

          const isRecommended = matchesTargetSubnet || (!targetSubnet && !isVirtual && isWifiOrLan);

          result.push({
            ip,
            ifaceName,
            url,
            isVirtual,
            isRecommended: Boolean(isRecommended)
          });
        }
      }
    }

    result.sort((a, b) => (b.isRecommended ? 1 : 0) - (a.isRecommended ? 1 : 0));
    return result;
  }

  getLocalLanIps() {
    const info = this.getLocalLanInfo(3000);
    const ips = info.map((i) => i.ip);
    return ips.length > 0 ? ips : ['127.0.0.1'];
  }
}

module.exports = {
  myDataDiyService: new MyDataDiyService(),
  validateMyDataFrames
};
