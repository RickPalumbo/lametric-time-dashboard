/**
 * Modulo per il monitoraggio in tempo reale dell'ETF:
 * Vanguard LifeStrategy® 60% Equity UCITS ETF - (EUR) Accumulating
 * Ticker Borsa Italiana (Milano): VNGA60.MI (ISIN: IE00BMVB5P51)
 *
 * Recupera la quotazione in Euro (€), la variazione giornaliera (% e €) e lo storico
 * recente da Yahoo Finance, generando anche un'icona 8x8 PNG dinamica (verde/rossa)
 * per il display del LaMetric TIME.
 */

const logger = require('../services/logger');
const { encodeRgbaPng8x8 } = require('../utils/png8x8');

/**
 * Genera un'icona PNG 8x8 con mini-grafico azionario (verde se >= 0, rosso/ambra se < 0).
 */
function generateStockTrendIcon(isPositive = true) {
  const lineColor = isPositive ? [0, 230, 118] : [248, 113, 113];
  const fillColor = isPositive ? [16, 78, 48] : [90, 28, 28];

  // Altezze delle 8 colonne (0 = alto, 7 = basso)
  const heights = isPositive ? [6, 5, 5, 4, 4, 2, 2, 1] : [1, 2, 2, 3, 4, 4, 5, 6];

  const grid = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => [0, 0, 0]));
  for (let c = 0; c < 8; c++) {
    const topRow = heights[c];
    grid[topRow][c] = lineColor;
    for (let r = topRow + 1; r < 8; r++) {
      grid[r][c] = fillColor;
    }
  }

  return encodeRgbaPng8x8(grid).dataUri;
}

class EtfService {
  constructor() {
    this.symbol = (process.env.ETF_SYMBOL || 'VNGA60.MI').trim();
    this.shortSymbol = (process.env.ETF_SHORT_SYMBOL || this.symbol.split('.')[0]).trim().slice(0, 10);
    this.isin = (process.env.ETF_ISIN || 'IE00BMVB5P51').trim();
    this.fullName = (process.env.ETF_NAME || 'Vanguard LifeStrategy® 60% Equity UCITS ETF (EUR) Accumulating').trim();
    this.cachedQuote = {
      available: true,
      symbol: this.symbol,
      shortSymbol: this.shortSymbol,
      isin: this.isin,
      name: this.fullName,
      currency: 'EUR',
      price: 36.9,
      previousClose: 37.185,
      changeAbs: -0.285,
      changePct: -0.77,
      isPositive: false,
      sparkline: [36.8, 37.0, 37.1, 37.18, 36.9],
      iconDataUri: generateStockTrendIcon(false),
      formatted: {
        price: '36.90 EUR',
        changePct: '-0.77%',
        displayLaMetric: `${this.shortSymbol} 36.90E -0.8%`,
        displayFull: '36.90 € (-0.77%)'
      },
      updatedAt: new Date().toISOString()
    };
    this.lastFetchMs = 0;
    this.refreshTimer = null;
  }

  /**
   * Restituisce immediatamente l'ultima quotazione in cache (per My Data DIY sincrono)
   * e avvia un refresh asincrono se la cache ha più di 4 minuti.
   */
  getQuoteSync() {
    if (Date.now() - this.lastFetchMs > 240000) {
      this.refreshQuote().catch(() => {});
    }
    return this.cachedQuote;
  }

  async refreshQuote() {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        this.symbol
      )}?interval=1d&range=15d`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(5000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          Accept: 'application/json'
        }
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} da Yahoo Finance`);
      }

      const data = await res.json();
      const result = data?.chart?.result?.[0];
      if (!result || !result.meta) {
        throw new Error(`Risposta Yahoo Finance non valida per ${this.symbol}`);
      }

      const meta = result.meta;
      const price = Number(meta.regularMarketPrice ?? 0);
      const prevClose = Number(meta.chartPreviousClose ?? meta.previousClose ?? price);
      const changeAbs = price - prevClose;
      const changePct = prevClose > 0 ? (changeAbs / prevClose) * 100 : 0;
      const isPositive = changeAbs >= 0;

      const rawCloses = result.indicators?.quote?.[0]?.close || [];
      const sparkline = rawCloses.filter((v) => typeof v === 'number' && Number.isFinite(v)).slice(-10);

      const sign = isPositive ? '+' : '';
      const priceStr = price.toFixed(2);
      const pctStr = `${sign}${changePct.toFixed(2)}%`;
      const shortPctStr = `${sign}${changePct.toFixed(1)}%`;

      this.cachedQuote = {
        available: true,
        symbol: this.symbol,
        shortSymbol: this.shortSymbol,
        isin: this.isin,
        name: this.fullName,
        currency: meta.currency || 'EUR',
        price,
        previousClose: prevClose,
        changeAbs: Number(changeAbs.toFixed(3)),
        changePct: Number(changePct.toFixed(2)),
        isPositive,
        sparkline: sparkline.length >= 2 ? sparkline : [prevClose, price],
        iconDataUri: generateStockTrendIcon(isPositive),
        formatted: {
          price: `${priceStr} EUR`,
          changePct: pctStr,
          displayLaMetric: `${this.shortSymbol} ${priceStr}E ${shortPctStr}`,
          displayFull: `${priceStr} € (${pctStr})`
        },
        updatedAt: new Date().toISOString()
      };
      this.lastFetchMs = Date.now();
      return this.cachedQuote;
    } catch (err) {
      logger.warn('INTEGRAZIONI', `Impossibile aggiornare quotazione ${this.symbol}: ${err.message}`);
      return this.cachedQuote;
    }
  }

  async sendQuoteNotification(lametricClient) {
    const q = await this.refreshQuote();
    const frames = [
      {
        icon: q.iconDataUri,
        text: `${this.shortSymbol} ${q.price.toFixed(2)} EUR`
      },
      {
        icon: q.iconDataUri,
        text: `OGGI ${q.formatted.changePct}`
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

    logger.info('INTEGRAZIONI', `Notifica ETF VNGA60.MI inviata al LaMetric (${q.formatted.displayFull})`);
    return { quote: q, result };
  }

  startAutoRefresh() {
    this.refreshQuote().catch(() => {});
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.refreshTimer = setInterval(() => {
      this.refreshQuote().catch(() => {});
    }, 300000); // Ogni 5 minuti
    if (this.refreshTimer.unref) {
      this.refreshTimer.unref();
    }
  }
}

const etfService = new EtfService();
etfService.generateStockTrendIcon = generateStockTrendIcon;

module.exports = etfService;
