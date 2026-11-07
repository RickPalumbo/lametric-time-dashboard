/**
 * Modulo per il monitoraggio dei Token utilizzati da Google Antigravity.
 * Legge direttamente i log locali dei transcript di Antigravity in:
 * <appDataDir>\brain\<conversation-id>\.system_generated\logs\transcript.jsonl
 *
 * Genera inoltre dinamicamente l'icona 8x8 PNG Base64 ("data:image/png;base64,...")
 * con una barretta circolare verde proporzionale alla % di utilizzo rimanente
 * per la matrice LED del LaMetric TIME.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const logger = require('../services/logger');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const AGY_SETTINGS_FILE = path.join(DATA_DIR, 'antigravity-settings.json');

// I 20 pixel del perimetro di un cerchio 8x8 ordinati in senso orario partendo dalle ore 12
const RING_PERIMETER_PIXELS = [
  [0, 4], [0, 5], [1, 6], [2, 7], [3, 7],
  [4, 7], [5, 7], [6, 6], [7, 5], [7, 4],
  [7, 3], [7, 2], [6, 1], [5, 0], [4, 0],
  [3, 0], [2, 0], [1, 1], [0, 2], [0, 3]
];

// Tabella CRC32 standard per la generazione di chunk PNG conformi alla specifica W3C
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

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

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
 * Genera una matrice 8x8 RGB e il corrispondente PNG 8x8 in formato data:image/png;base64,...
 * che disegna una barretta circolare verde in base alla % di token rimanente.
 */
function generateCircularRingIcon(percentRemaining = 75) {
  const pct = Math.max(0, Math.min(100, Number(percentRemaining) || 0));
  const totalSegments = RING_PERIMETER_PIXELS.length; // 20 segmenti (5% ciascuno)
  const litSegments = pct > 0 ? Math.max(1, Math.round((pct / 100) * totalSegments)) : 0;

  // Colore principale verde brillante (o ambra/rosso se sta per esaurirsi, pur mantenendo dominante verde)
  const activeColor = pct > 20 ? [0, 230, 118] : [255, 167, 38]; // #00e676 verde brillante
  const trackColor = [18, 48, 32]; // Traccia circolare verde scuro
  const centerColor = pct > 50 ? [16, 185, 129] : pct > 20 ? [245, 158, 11] : [239, 68, 68];

  // Inizializza griglia 8x8 nera
  const grid = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => [0, 0, 0]));
  const hexGrid = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => '#080b10'));

  // Disegna la traccia circolare completa
  RING_PERIMETER_PIXELS.forEach(([r, c], idx) => {
    if (idx < litSegments) {
      grid[r][c] = activeColor;
      hexGrid[r][c] = pct > 20 ? '#00e676' : '#ffa726';
    } else {
      grid[r][c] = trackColor;
      hexGrid[r][c] = '#143322';
    }
  });

  // Punto luminoso 2x2 al centro del cerchio
  const centerCoords = [
    [3, 3], [3, 4],
    [4, 3], [4, 4]
  ];
  centerCoords.forEach(([r, c]) => {
    grid[r][c] = centerColor;
    hexGrid[r][c] = pct > 50 ? '#10b981' : pct > 20 ? '#f59e0b' : '#ef4444';
  });

  // Costruzione buffer PNG 8x8 RGBA (color type 6, bit depth 8)
  const rawScanlines = Buffer.alloc(8 * (1 + 8 * 4));
  let offset = 0;
  for (let r = 0; r < 8; r++) {
    rawScanlines[offset++] = 0; // Filter type 0 (None)
    for (let c = 0; c < 8; c++) {
      const [red, green, blue] = grid[r][c];
      rawScanlines[offset++] = red;
      rawScanlines[offset++] = green;
      rawScanlines[offset++] = blue;
      rawScanlines[offset++] = red === 0 && green === 0 && blue === 0 ? 0 : 255;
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
  const pngBuffer = Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idatData),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);

  return {
    dataUri: `data:image/png;base64,${pngBuffer.toString('base64')}`,
    hexGrid
  };
}

function getAntigravityBrainDir() {
  if (process.env.ANTIGRAVITY_BRAIN_DIR && fs.existsSync(process.env.ANTIGRAVITY_BRAIN_DIR)) {
    return process.env.ANTIGRAVITY_BRAIN_DIR;
  }
  const defaultPath = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
  return fs.existsSync(defaultPath) ? defaultPath : null;
}

function formatTokenCount(num) {
  if (!num || num <= 0) return '0';
  if (num >= 1000000) {
    return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  }
  if (num >= 1000) {
    return Math.round(num / 1000) + 'k';
  }
  return String(num);
}

class AntigravityTokenService {
  constructor() {
    this.cachedMetrics = null;
    this.lastReadTime = 0;
    this.watcherInterval = null;
    this.lastSeenStepKey = null;
    this.wasWorkingInCurrentTurn = false;
    this.settings = {
      mode: 'quota', // 'quota' (Quota reale del piano Antigravity: 5h limit / weekly limit) o 'budget' (calcolo token grezzi)
      quotaPercent: 98, // Predefinito sul 5h limit reale (es. 98% left)
      quotaLabel: 'Limite 5h (98%)',
      dailyBudgetTokens: 2000000, // Budget giornaliero token grezzi
      showGoalBarOnLaMetric: true,
      notifyOnFinish: true // Invia automaticamente una notifica sul LaMetric quando Antigravity termina un lavoro
    };
    this._loadSettings();
  }

  _loadSettings() {
    try {
      if (fs.existsSync(AGY_SETTINGS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(AGY_SETTINGS_FILE, 'utf8'));
        if (parsed.mode === 'quota' || parsed.mode === 'budget') {
          this.settings.mode = parsed.mode;
        }
        if (Number.isFinite(Number(parsed.quotaPercent))) {
          this.settings.quotaPercent = Math.max(0, Math.min(100, Math.round(Number(parsed.quotaPercent))));
        }
        if (parsed.quotaLabel) {
          this.settings.quotaLabel = String(parsed.quotaLabel);
        }
        if (parsed.dailyBudgetTokens && Number(parsed.dailyBudgetTokens) >= 10000) {
          this.settings.dailyBudgetTokens = Number(parsed.dailyBudgetTokens);
        }
        if (typeof parsed.showGoalBarOnLaMetric === 'boolean') {
          this.settings.showGoalBarOnLaMetric = parsed.showGoalBarOnLaMetric;
        }
        if (typeof parsed.notifyOnFinish === 'boolean') {
          this.settings.notifyOnFinish = parsed.notifyOnFinish;
        }
      }
    } catch {
      // Usa default
    }
  }

  updateSettings({ mode, quotaPercent, quotaLabel, dailyBudgetTokens, showGoalBarOnLaMetric, notifyOnFinish } = {}) {
    if (mode === 'quota' || mode === 'budget') {
      this.settings.mode = mode;
    }
    if (quotaPercent !== undefined) {
      const qVal = Number(quotaPercent);
      if (Number.isFinite(qVal)) {
        this.settings.quotaPercent = Math.max(0, Math.min(100, Math.round(qVal)));
      }
    }
    if (quotaLabel !== undefined && quotaLabel !== null) {
      this.settings.quotaLabel = String(quotaLabel);
    }
    if (dailyBudgetTokens !== undefined) {
      const val = Number(dailyBudgetTokens);
      if (Number.isFinite(val) && val >= 10000 && val <= 1000000000) {
        this.settings.dailyBudgetTokens = Math.round(val);
      }
    }
    if (typeof showGoalBarOnLaMetric === 'boolean') {
      this.settings.showGoalBarOnLaMetric = showGoalBarOnLaMetric;
    }
    if (typeof notifyOnFinish === 'boolean') {
      this.settings.notifyOnFinish = notifyOnFinish;
    }
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(AGY_SETTINGS_FILE, JSON.stringify(this.settings, null, 2), 'utf8');
    } catch {}
    this.cachedMetrics = null;
    return this.getMetrics(true);
  }

  getMetrics(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && this.cachedMetrics && now - this.lastReadTime < 4000) {
      return this.cachedMetrics;
    }

    const brainDir = getAntigravityBrainDir();
    const dailyBudgetTokens = this.settings.dailyBudgetTokens || 2000000;

    if (!brainDir) {
      const fallbackIcon = generateCircularRingIcon(100);
      return {
        available: false,
        error: 'Cartella dei transcript di Antigravity non trovata su questo computer.',
        dailyBudgetTokens,
        percentUsed: 0,
        percentRemaining: 100,
        sessionTokens: 0,
        todayTokens: 0,
        totalTokens: 0,
        ringIconDataUri: fallbackIcon.dataUri,
        ringHexGrid: fallbackIcon.hexGrid,
        formatted: {
          session: '0',
          today: '0',
          total: '0',
          budget: formatTokenCount(dailyBudgetTokens),
          percentRemaining: '100%',
          percentUsed: '0%',
          displayShort: 'AGY: 0 tok'
        }
      };
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    let totalInput = 0;
    let totalOutput = 0;
    let todayInput = 0;
    let todayOutput = 0;
    let sessionInput = 0;
    let sessionOutput = 0;

    let latestMtime = 0;
    let latestConversationId = null;

    try {
      const dirs = fs.readdirSync(brainDir);

      for (const d of dirs) {
        const transcriptPath = path.join(brainDir, d, '.system_generated', 'logs', 'transcript.jsonl');
        try {
          if (fs.existsSync(transcriptPath)) {
            const stat = fs.statSync(transcriptPath);
            if (stat.mtimeMs > latestMtime) {
              latestMtime = stat.mtimeMs;
              latestConversationId = d;
            }
          }
        } catch {}
      }

      for (const d of dirs) {
        const transcriptPath = path.join(brainDir, d, '.system_generated', 'logs', 'transcript.jsonl');
        if (!fs.existsSync(transcriptPath)) continue;

        try {
          const content = fs.readFileSync(transcriptPath, 'utf8');
          const lines = content.split(/\r?\n/);
          const isLatestSession = d === latestConversationId;

          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const entry = JSON.parse(line);
              const inp = Number(entry.input_tokens) || 0;
              const out = Number(entry.output_tokens) || 0;

              totalInput += inp;
              totalOutput += out;

              if (entry.created_at && String(entry.created_at).startsWith(todayIso)) {
                todayInput += inp;
                todayOutput += out;
              }

              if (isLatestSession) {
                sessionInput += inp;
                sessionOutput += out;
              }
            } catch {}
          }
        } catch {}
      }

      const totalTokens = totalInput + totalOutput;
      const todayTokens = todayInput + todayOutput;
      const sessionTokens = sessionInput + sessionOutput;

      const effectiveToday = todayTokens > 0 ? todayTokens : sessionTokens;
      const isQuotaMode = this.settings.mode === 'quota';
      const budgetPctUsed = Math.min(100, Math.round((effectiveToday / dailyBudgetTokens) * 100));
      const budgetPctRemaining = Math.max(0, 100 - budgetPctUsed);

      const percentRemaining = isQuotaMode ? this.settings.quotaPercent : budgetPctRemaining;
      const percentUsed = 100 - percentRemaining;

      const ringIcon = generateCircularRingIcon(percentRemaining);

      const formatted = {
        session: formatTokenCount(sessionTokens),
        today: formatTokenCount(effectiveToday),
        total: formatTokenCount(totalTokens),
        budget: formatTokenCount(dailyBudgetTokens),
        percentRemaining: `${percentRemaining}%`,
        percentUsed: `${percentUsed}%`,
        totalWithUnit: `${formatTokenCount(totalTokens)} TOK`,
        displayShort: isQuotaMode ? `${percentRemaining}% RIMASTO` : `OGGI ${formatTokenCount(effectiveToday)}`,
        displayFull: `Rimasto: ${percentRemaining}% | Oggi: ${formatTokenCount(effectiveToday)} | Tot: ${formatTokenCount(totalTokens)}`
      };

      this.cachedMetrics = {
        available: true,
        brainDir,
        latestConversationId,
        mode: this.settings.mode,
        quotaPercent: this.settings.quotaPercent,
        quotaLabel: this.settings.quotaLabel,
        notifyOnFinish: this.settings.notifyOnFinish,
        dailyBudgetTokens,
        percentUsed,
        percentRemaining,
        budgetPctRemaining,
        budgetPctUsed,
        sessionInput,
        sessionOutput,
        sessionTokens,
        todayInput,
        todayOutput,
        todayTokens: effectiveToday,
        totalInput,
        totalOutput,
        totalTokens,
        ringIconDataUri: ringIcon.dataUri,
        ringHexGrid: ringIcon.hexGrid,
        formatted,
        updatedAt: new Date().toISOString()
      };
      this.lastReadTime = now;

      return this.cachedMetrics;
    } catch (err) {
      logger.error('INTEGRAZIONI', 'Errore nella lettura dei token di Antigravity', { error: err.message });
      const fallbackIcon = generateCircularRingIcon(100);
      return {
        available: false,
        error: err.message,
        notifyOnFinish: this.settings.notifyOnFinish,
        dailyBudgetTokens,
        percentUsed: 0,
        percentRemaining: 100,
        sessionTokens: 0,
        todayTokens: 0,
        totalTokens: 0,
        ringIconDataUri: fallbackIcon.dataUri,
        ringHexGrid: fallbackIcon.hexGrid,
        formatted: {
          session: '0',
          today: '0',
          total: '0',
          budget: formatTokenCount(dailyBudgetTokens),
          percentRemaining: '100%',
          percentUsed: '0%',
          displayShort: 'AGY: 0'
        }
      };
    }
  }

  /**
   * Invia una notifica sul LaMetric TIME quando Antigravity ha completato un lavoro
   * (es. "AGY HA FINITO! CONTROLLA IL PC").
   */
  async sendTaskFinishedNotification(lametricClient, customMessage = null) {
    const m = this.getMetrics(false);
    const text = customMessage || 'AGY HA FINITO! CONTROLLA IL PC';

    const result = await lametricClient.sendNotification({
      priority: 'info',
      icon_type: 'info',
      lifeTime: 90000,
      model: {
        cycles: 3,
        frames: [
          {
            icon: m.ringIconDataUri,
            text
          },
          {
            icon: m.ringIconDataUri,
            text: `QUOTA ${m.percentRemaining}% • OGGI ${m.formatted.today}`
          }
        ],
        sound: {
          category: 'notifications',
          id: 'positive1',
          repeat: 1
        }
      }
    });

    logger.info('INTEGRAZIONI', `Notifica fine lavoro Antigravity inviata al LaMetric: "${text}"`);
    return { text, result };
  }

  /**
   * Monitora il file transcript.jsonl attivo e invia automaticamente una notifica al LaMetric
   * appena Antigravity termina il suo turno di lavoro (step PLANNER_RESPONSE finale senza tool_calls).
   */
  startCompletionWatcher(lametricClient) {
    if (this.watcherInterval) clearInterval(this.watcherInterval);

    const checkLatestStep = () => {
      const brainDir = getAntigravityBrainDir();
      if (!brainDir) return null;

      let latestMtime = 0;
      let latestConvId = null;
      let latestPath = null;

      try {
        for (const d of fs.readdirSync(brainDir)) {
          const p = path.join(brainDir, d, '.system_generated', 'logs', 'transcript.jsonl');
          if (fs.existsSync(p)) {
            const st = fs.statSync(p);
            if (st.mtimeMs > latestMtime) {
              latestMtime = st.mtimeMs;
              latestConvId = d;
              latestPath = p;
            }
          }
        }
        if (!latestPath) return null;

        const content = fs.readFileSync(latestPath, 'utf8').trim();
        if (!content) return null;
        const lines = content.split(/\r?\n/);
        const lastLine = lines[lines.length - 1];
        const entry = JSON.parse(lastLine);
        return { convId: latestConvId, entry };
      } catch {
        return null;
      }
    };

    // Inizializza lo stato attuale all'avvio per non inviare notifiche vecchie
    const initial = checkLatestStep();
    if (initial && initial.entry) {
      this.lastSeenStepKey = `${initial.convId}:${initial.entry.step_index}`;
    }

    this.watcherInterval = setInterval(async () => {
      if (!this.settings.notifyOnFinish) return;

      const current = checkLatestStep();
      if (!current || !current.entry) return;

      const { convId, entry } = current;
      const stepKey = `${convId}:${entry.step_index}:${entry.status}`;

      // Se Antigravity sta lavorando (input utente o chiamata tool in corso)
      const hasTools = Array.isArray(entry.tool_calls) && entry.tool_calls.length > 0;
      if (entry.type === 'USER_INPUT' || hasTools || entry.status !== 'DONE') {
        this.wasWorkingInCurrentTurn = true;
        this.lastSeenStepKey = stepKey;
        return;
      }

      // Se lo step è PLANNER_RESPONSE con status DONE e NESSUNA tool_call -> Antigravity ha finito!
      if (
        entry.type === 'PLANNER_RESPONSE' &&
        entry.status === 'DONE' &&
        !hasTools &&
        this.lastSeenStepKey !== stepKey
      ) {
        this.lastSeenStepKey = stepKey;
        if (this.wasWorkingInCurrentTurn) {
          this.wasWorkingInCurrentTurn = false;
          try {
            await this.sendTaskFinishedNotification(lametricClient, 'AGY HA FINITO! CONTROLLA IL PC');
          } catch (err) {
            logger.warn('INTEGRAZIONI', 'Errore invio notifica automatica fine lavoro Antigravity', {
              error: err.message
            });
          }
        }
      }
    }, 3500);

    if (this.watcherInterval.unref) {
      this.watcherInterval.unref();
    }
  }

  /**
   * Restituisce i frame ufficiali ottimizzati per My Data DIY:
   * 1. Barretta circolare verde 8x8 + % rimanente di utilizzo (con barra progresso goalData)
   * 2. Quanti token sono stati utilizzati OGGI
   * 3. Quanti token sono stati utilizzati in TOTALE
   * 4. Quotazione ETF Vanguard LifeStrategy 60% (VNGA60.MI) in EUR
   */
  buildOptimalLaMetricFrames() {
    this.getMetrics(true);
    return [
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
    ];
  }
}

module.exports = new AntigravityTokenService();
