/**
 * Modulo per il monitoraggio dei Token utilizzati da Google Antigravity.
 * Legge direttamente i log locali dei transcript di Antigravity in:
 * <appDataDir>\brain\<conversation-id>\.system_generated\logs\transcript.jsonl
 * e calcola i token di sessione, odierni e totali per visualizzarli sul LaMetric TIME.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const logger = require('../services/logger');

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
  }

  getMetrics(forceRefresh = false) {
    const now = Date.now();
    // Cache di 5 secondi per non sovraccaricare la lettura disco
    if (!forceRefresh && this.cachedMetrics && now - this.lastReadTime < 5000) {
      return this.cachedMetrics;
    }

    const brainDir = getAntigravityBrainDir();
    if (!brainDir) {
      return {
        available: false,
        error: 'Cartella dei transcript di Antigravity non trovata su questo computer.',
        sessionTokens: 0,
        todayTokens: 0,
        totalTokens: 0,
        formatted: {
          session: '0',
          today: '0',
          total: '0',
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

      // 1. Trova la sessione più recente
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

      // 2. Calcola i token totali e odierni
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

      // Calcola trend delle ultime sessioni per chartData (in migliaia di token)
      const sessionHistory = [];
      for (const d of dirs) {
        const transcriptPath = path.join(brainDir, d, '.system_generated', 'logs', 'transcript.jsonl');
        if (!fs.existsSync(transcriptPath)) continue;
        try {
          const stat = fs.statSync(transcriptPath);
          const lines = fs.readFileSync(transcriptPath, 'utf8').split(/\r?\n/);
          let sessTok = 0;
          for (const l of lines) {
            if (!l.trim()) continue;
            try {
              const o = JSON.parse(l);
              sessTok += (Number(o.input_tokens) || 0) + (Number(o.output_tokens) || 0);
            } catch {}
          }
          if (sessTok > 0) {
            sessionHistory.push({ mtime: stat.mtimeMs, tokK: Math.max(1, Math.round(sessTok / 1000)) });
          }
        } catch {}
      }
      sessionHistory.sort((a, b) => a.mtime - b.mtime);
      const sparklineData = sessionHistory.slice(-8).map((s) => s.tokK);

      const formatted = {
        session: formatTokenCount(sessionTokens),
        today: formatTokenCount(todayTokens),
        total: formatTokenCount(totalTokens),
        totalWithUnit: `${formatTokenCount(totalTokens)} TOK`,
        displayShort: `AGY: ${formatTokenCount(totalTokens)}`,
        displayFull: `Totale Token: ${formatTokenCount(totalTokens)}`
      };

      this.cachedMetrics = {
        available: true,
        brainDir,
        latestConversationId,
        sessionInput,
        sessionOutput,
        sessionTokens,
        todayInput,
        todayOutput,
        todayTokens,
        totalInput,
        totalOutput,
        totalTokens,
        sparklineData,
        formatted,
        updatedAt: new Date().toISOString()
      };
      this.lastReadTime = now;

      return this.cachedMetrics;
    } catch (err) {
      logger.error('INTEGRAZIONI', 'Errore nella lettura dei token di Antigravity', { error: err.message });
      return {
        available: false,
        error: err.message,
        sessionTokens: 0,
        todayTokens: 0,
        totalTokens: 0,
        formatted: { session: '0', today: '0', total: '0', displayShort: 'AGY: 0' }
      };
    }
  }
}

module.exports = new AntigravityTokenService();
