/**
 * Logica Frontend per la Dashboard Locale LaMetric TIME (Pre-2022)
 * Include simulatore Matrice LED 37x8 con supporto icone 8x8 custom (anello verde token),
 * barra goalData, gestione conferme, editor My Data DIY e controllo completo API Locale v2.
 */

const state = {
  meta: null,
  config: null,
  device: null,
  apps: {},
  notifications: { queue: [], current: {} },
  mydata: null,
  logs: [],
  antigravity: null,
  ledPreview: {
    text: '70%',
    icon: 'i2867',
    customIconGrid: null,
    scrollOffset: 0,
    goalData: null,
    chartData: null,
    agyCycleIndex: 0
  }
};

// Font 3x5 compatto per il simulatore matrice LED 37x8
const PIXEL_FONT_5H = {
  ' ': ['000', '000', '000', '000', '000'],
  '!': ['010', '010', '010', '000', '010'],
  ':': ['000', '010', '000', '010', '000'],
  '.': ['000', '000', '000', '000', '010'],
  ',': ['000', '000', '000', '010', '100'],
  '-': ['000', '000', '111', '000', '000'],
  '+': ['000', '010', '111', '010', '000'],
  '/': ['001', '001', '010', '100', '100'],
  '%': ['101', '001', '010', '100', '101'],
  '?': ['111', '001', '011', '000', '010'],
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  A: ['010', '101', '111', '101', '101'],
  B: ['110', '101', '110', '101', '110'],
  C: ['011', '100', '100', '100', '011'],
  D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'],
  F: ['111', '100', '110', '100', '100'],
  G: ['011', '100', '101', '101', '011'],
  H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '010'],
  K: ['101', '101', '110', '101', '101'],
  L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '101', '101', '101'],
  N: ['111', '101', '101', '101', '101'],
  O: ['010', '101', '101', '101', '010'],
  P: ['110', '101', '110', '100', '100'],
  Q: ['010', '101', '101', '111', '011'],
  R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'],
  V: ['101', '101', '101', '101', '010'],
  W: ['101', '101', '101', '111', '101'],
  X: ['101', '101', '010', '101', '101'],
  Y: ['101', '101', '010', '010', '010'],
  Z: ['111', '001', '010', '100', '111']
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4500);
}

async function apiCall(path, options = {}) {
  const headers = {
    Accept: 'application/json',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {})
  };
  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Errore HTTP ${res.status}`);
  }
  return data;
}

/**
 * Chiede conferma all'utente tramite finestra modale prima di interrompere riproduzioni
 * o modificare impostazioni del dispositivo.
 */
function askConfirmation(message) {
  if (!message) return Promise.resolve(true);
  return new Promise((resolve) => {
    const modal = document.getElementById('confirm-modal');
    const msgEl = document.getElementById('confirm-modal-message');
    const btnCancel = document.getElementById('btn-modal-cancel');
    const btnConfirm = document.getElementById('btn-modal-confirm');

    msgEl.textContent = message;
    modal.classList.remove('hidden');
    btnConfirm.focus();

    const cleanup = (result) => {
      modal.classList.add('hidden');
      btnCancel.removeEventListener('click', onCancel);
      btnConfirm.removeEventListener('click', onConfirm);
      resolve(result);
    };
    const onCancel = () => cleanup(false);
    const onConfirm = () => cleanup(true);

    btnCancel.addEventListener('click', onCancel);
    btnConfirm.addEventListener('click', onConfirm);
  });
}

// ============================================================================
// SIMULATORE MATRICE LED 37x8 (CON SUPPORTO ICONA ANELLO VERDE 8x8)
// ============================================================================
function startLedMatrixLoop() {
  const canvas = document.getElementById('led-matrix-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const cols = 37;
  const rows = 8;
  const cellSize = 16;

  setInterval(() => {
    const grid = Array.from({ length: rows }, () => Array(cols).fill('#12161d'));

    // Disegna icona 8x8 nelle prime 8 colonne:
    // Se è presente una griglia 8x8 custom (es. l'anello circolare verde di Antigravity), usa quella
    if (Array.isArray(state.ledPreview.customIconGrid) && state.ledPreview.customIconGrid.length === 8) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const pxColor = state.ledPreview.customIconGrid[r]?.[c];
          if (pxColor) {
            grid[r][c] = pxColor;
          }
        }
      }
    } else {
      const iconColor =
        state.meta?.presetIcons?.find((i) => i.id === state.ledPreview.icon)?.color || '#f59e0b';
      const iconPattern = [
        '00111100',
        '01000010',
        '10100101',
        '10000001',
        '10100101',
        '10011001',
        '01000010',
        '00111100'
      ];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (iconPattern[r][c] === '1') {
            grid[r][c] = iconColor;
          }
        }
      }
    }

    if (Array.isArray(state.ledPreview.chartData) && state.ledPreview.chartData.length >= 2) {
      const vals = state.ledPreview.chartData;
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      const span = Math.max(1, max - min);
      for (let i = 0; i < Math.min(27, vals.length); i++) {
        const level = Math.round(((vals[i] - min) / span) * 7);
        for (let r = 7; r >= 7 - level; r--) {
          grid[r][9 + i] = '#38bdf8';
        }
      }
    } else {
      const normalized = String(state.ledPreview.text || 'LAMETRIC')
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      const textCols = [];
      for (const ch of normalized) {
        const glyph = PIXEL_FONT_5H[ch] || PIXEL_FONT_5H['?'];
        for (let col = 0; col < 3; col++) {
          const colBits = [0, 0, 0, 0, 0].map((_, rowIdx) => glyph[rowIdx][col] === '1');
          textCols.push(colBits);
        }
        textCols.push([false, false, false, false, false]);
      }

      const availWidth = cols - 9;
      let offset = 0;
      if (textCols.length > availWidth) {
        offset = state.ledPreview.scrollOffset % (textCols.length + 8);
        state.ledPreview.scrollOffset += 1;
      } else {
        state.ledPreview.scrollOffset = 0;
      }

      // Centra il testo se è corto (es. "70%") e c'è spazio
      const startX = textCols.length < availWidth ? Math.floor((availWidth - textCols.length) / 2) : 0;

      for (let x = 0; x < availWidth; x++) {
        const srcCol = textCols.length < availWidth ? textCols[x - startX] : textCols[x + offset];
        if (!srcCol) continue;
        for (let y = 0; y < 5; y++) {
          if (srcCol[y]) {
            grid[y + 1][9 + x] = '#f8fafc';
          }
        }
      }

      // Se presente goalData disegna la barra di avanzamento verde sull'ultima riga (riga 7)
      if (state.ledPreview.goalData) {
        const { start = 0, current = 50, end = 100 } = state.ledPreview.goalData;
        const numCurrent = Number(current) || 0;
        const ratio = Math.max(0, Math.min(1, (numCurrent - start) / Math.max(1, end - start)));
        const filled = Math.round(ratio * availWidth);
        for (let x = 0; x < availWidth; x++) {
          grid[7][9 + x] = x < filled ? '#00e676' : '#1e293b';
        }
      }
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = grid[r][c];
        ctx.beginPath();
        ctx.roundRect(c * cellSize + 2, r * cellSize + 2, cellSize - 4, cellSize - 4, 3);
        ctx.fill();
      }
    }
  }, 150);
}

function setLedPreview({
  text,
  icon = 'i2867',
  customIconGrid = null,
  goalData = null,
  chartData = null,
  caption = null
}) {
  state.ledPreview.text = text || 'LAMETRIC';
  state.ledPreview.icon = icon || 'i2867';
  state.ledPreview.customIconGrid = customIconGrid;
  state.ledPreview.goalData = goalData;
  state.ledPreview.chartData = chartData;
  state.ledPreview.scrollOffset = 0;
  const captionEl = document.getElementById('led-preview-caption');
  if (caption && captionEl) {
    captionEl.textContent = caption;
  }
}

/**
 * Cicla sul simulatore LED 37x8 i 3 frame reali dei Token Antigravity
 * (1: Anello circolare verde + % rimasta con barra; 2: OGGI; 3: TOTALE)
 */
function cycleAntigravityPreview(advance = false) {
  const m = state.antigravity;
  if (!m) return;

  if (advance) {
    state.ledPreview.agyCycleIndex = (state.ledPreview.agyCycleIndex + 1) % 3;
  }
  const idx = state.ledPreview.agyCycleIndex;

  if (idx === 0) {
    setLedPreview({
      text: `${m.percentRemaining}%`,
      customIconGrid: m.ringHexGrid || null,
      goalData: { start: 0, current: m.percentRemaining, end: 100, unit: '%' },
      caption: `Frame 1/3 • Barretta circolare verde: ${m.percentRemaining}% utilizzo rimanente`
    });
  } else if (idx === 1) {
    setLedPreview({
      text: `OGGI ${m.formatted.today}`,
      customIconGrid: m.ringHexGrid || null,
      goalData: null,
      caption: `Frame 2/3 • Token utilizzati OGGI: ${m.formatted.today}`
    });
  } else {
    setLedPreview({
      text: `TOT ${m.formatted.total}`,
      icon: 'i34',
      customIconGrid: null,
      goalData: null,
      caption: `Frame 3/3 • Token utilizzati in TOTALE: ${m.formatted.total}`
    });
  }
}

// ============================================================================
// CARICAMENTO INIZIALE E AGGIORNAMENTO UI
// ============================================================================
async function initDashboard() {
  setupNavigation();
  startLedMatrixLoop();

  try {
    const [metaRes, cfgRes] = await Promise.all([apiCall('/api/meta'), apiCall('/api/config')]);
    state.meta = metaRes;
    state.config = cfgRes.config;

    populateStaticSelectors();
    renderCapabilitiesTable();
    applyConfigToForms();

    await Promise.all([
      refreshDeviceAndApps(),
      refreshNotifications(),
      refreshMyDataConfig(),
      refreshLogs(),
      refreshAntigravityMetrics(true),
      refreshTodoSummary(),
      refreshEtfQuote()
    ]);
  } catch (err) {
    showToast(`Errore di inizializzazione: ${err.message}`, 'error');
  }

  bindEventListeners();
}

function setupNavigation() {
  const tabs = document.querySelectorAll('.nav-tab');
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      switchSection(tab.dataset.section);
    });
  });

  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchSection(btn.dataset.goto);
    });
  });
}

function switchSection(sectionId) {
  document.querySelectorAll('.nav-tab').forEach((t) => {
    const isTarget = t.dataset.section === sectionId;
    t.classList.toggle('active', isTarget);
    t.setAttribute('aria-selected', isTarget ? 'true' : 'false');
  });
  document.querySelectorAll('.tab-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `sec-${sectionId}`);
  });
}

function populateStaticSelectors() {
  const icons = state.meta?.presetIcons || [];
  const quickSelect = document.getElementById('quick-notif-icon');
  const fullSelect = document.getElementById('notif-icon-select');

  const optionsHtml = icons
    .map((ic) => `<option value="${escapeHtml(ic.id)}">${escapeHtml(ic.name)} (${escapeHtml(ic.id)})</option>`)
    .join('');

  if (quickSelect) quickSelect.innerHTML = optionsHtml;
  if (fullSelect) fullSelect.innerHTML = optionsHtml;
}

function renderCapabilitiesTable() {
  const tbody = document.getElementById('capabilities-table-body');
  if (!tbody || !state.meta?.capabilities) return;

  tbody.innerHTML = state.meta.capabilities
    .map((cap) => {
      let badgeClass = 'cap-supported';
      if (cap.status === 'requires_setup') badgeClass = 'cap-setup';
      if (cap.status === 'unsupported') badgeClass = 'cap-unsupported';
      return `
        <tr>
          <td><strong>${escapeHtml(cap.category)}</strong></td>
          <td>${escapeHtml(cap.title)}</td>
          <td><code>${escapeHtml(cap.endpoint)}</code></td>
          <td><span class="cap-badge ${badgeClass}">${escapeHtml(cap.statusLabel)}</span></td>
          <td>${escapeHtml(cap.details)}</td>
        </tr>
      `;
    })
    .join('');
}

function applyConfigToForms() {
  const cfg = state.config;
  if (!cfg) return;

  const demoBanner = document.getElementById('demo-banner');
  const headerDemoToggle = document.getElementById('header-demo-toggle');
  const cfgDemoToggle = document.getElementById('cfg-demo-mode');

  if (demoBanner) demoBanner.classList.toggle('hidden', !cfg.demoMode);
  if (headerDemoToggle) headerDemoToggle.checked = cfg.demoMode;
  if (cfgDemoToggle) cfgDemoToggle.checked = cfg.demoMode;

  const cfgIp = document.getElementById('cfg-ip');
  const cfgProto = document.getElementById('cfg-protocol');
  const cfgTimeout = document.getElementById('cfg-timeout');
  const cfgPersist = document.getElementById('cfg-persist-secrets');

  if (cfgIp) cfgIp.value = cfg.ip || '';
  if (cfgProto) cfgProto.value = `${cfg.protocol}:${cfg.port}`;
  if (cfgTimeout) cfgTimeout.value = cfg.timeoutMs || 5000;
  if (cfgPersist) cfgPersist.checked = cfg.persistSecrets;

  const apiKeyBadge = document.getElementById('apikey-badge');
  if (apiKeyBadge) {
    if (cfg.hasApiKey) {
      apiKeyBadge.textContent = `Configurata (${cfg.apiKeyMasked})`;
      apiKeyBadge.style.color = '#6ee7b7';
    } else {
      apiKeyBadge.textContent = 'Non configurata';
      apiKeyBadge.style.color = '#fca5a5';
    }
  }

  const connCardBadge = document.getElementById('conn-card-badge');
  if (connCardBadge) {
    if (cfg.hasApiKey && cfg.ip) {
      connCardBadge.textContent = 'Configurato';
      connCardBadge.className = 'cap-badge cap-supported';
    } else {
      connCardBadge.textContent = 'Richiede configurazione';
      connCardBadge.className = 'cap-badge cap-setup';
    }
  }

  // Indicator App
  const indPkg = document.getElementById('ind-package');
  const indWid = document.getElementById('ind-widget');
  const indBadge = document.getElementById('ind-token-badge');
  if (indPkg) indPkg.value = cfg.indicatorApp.packageName || '';
  if (indWid) indWid.value = cfg.indicatorApp.widgetId || '1';
  if (indBadge) {
    indBadge.textContent = cfg.indicatorApp.hasAccessToken
      ? `Salvato (${cfg.indicatorApp.accessTokenMasked})`
      : 'Non salvato';
  }

  // Integrazioni
  const zapEnabled = document.getElementById('zapier-enabled');
  const zapUrlBadge = document.getElementById('zapier-url-badge');
  const zapTokBadge = document.getElementById('zapier-token-badge');
  const zapStatusBadge = document.getElementById('zapier-status-badge');

  if (zapEnabled) zapEnabled.checked = cfg.integrations.zapier.enabled;
  if (zapUrlBadge) {
    zapUrlBadge.textContent = cfg.integrations.zapier.hasWebhookUrl
      ? `Salvato (${cfg.integrations.zapier.webhookUrlMasked})`
      : 'Non configurato';
  }
  if (zapTokBadge) {
    zapTokBadge.textContent = cfg.integrations.zapier.hasIncomingToken
      ? `Salvato (${cfg.integrations.zapier.incomingTokenMasked})`
      : 'Non configurato';
  }
  if (zapStatusBadge) {
    zapStatusBadge.textContent = cfg.integrations.zapier.enabled ? 'Abilitato' : 'Disabilitato';
    zapStatusBadge.className = `cap-badge ${cfg.integrations.zapier.enabled ? 'cap-supported' : 'cap-setup'}`;
  }

  const haEnabled = document.getElementById('ha-enabled');
  const haBaseUrl = document.getElementById('ha-base-url');
  const haEntity = document.getElementById('ha-entity-id');
  const haTokBadge = document.getElementById('ha-token-badge');
  const haStatusBadge = document.getElementById('ha-status-badge');

  if (haEnabled) haEnabled.checked = cfg.integrations.homeAssistant.enabled;
  if (haBaseUrl) haBaseUrl.value = cfg.integrations.homeAssistant.baseUrl || '';
  if (haEntity) haEntity.value = cfg.integrations.homeAssistant.entityId || '';
  if (haTokBadge) {
    haTokBadge.textContent = cfg.integrations.homeAssistant.hasAccessToken
      ? `Salvato (${cfg.integrations.homeAssistant.accessTokenMasked})`
      : 'Non configurato';
  }
  if (haStatusBadge) {
    haStatusBadge.textContent = cfg.integrations.homeAssistant.enabled ? 'Abilitato' : 'Disabilitato';
    haStatusBadge.className = `cap-badge ${cfg.integrations.homeAssistant.enabled ? 'cap-supported' : 'cap-setup'}`;
  }
}

async function refreshDeviceAndApps() {
  const pill = document.getElementById('connection-indicator');
  const statusText = document.getElementById('conn-status-text');
  const ovStatus = document.getElementById('ov-status');

  try {
    const [devRes, appsRes] = await Promise.all([apiCall('/api/device/status'), apiCall('/api/apps')]);
    state.device = devRes.data;
    state.apps = appsRes.data || {};

    if (devRes.demoMode) {
      if (pill) pill.className = 'conn-pill conn-demo';
      if (statusText) statusText.textContent = 'Modalità Demo (Simulato)';
      if (ovStatus) ovStatus.textContent = 'Modalità Demo Attiva';
    } else {
      if (pill) pill.className = 'conn-pill conn-online';
      if (statusText) statusText.textContent = `Connesso (${state.device.wifi?.ip || state.config.ip})`;
      if (ovStatus) ovStatus.textContent = 'Connesso via API Locale v2';
    }

    renderDeviceStats();
    renderAppsList();
  } catch (err) {
    if (pill) pill.className = 'conn-pill conn-offline';
    if (statusText) statusText.textContent = 'Dispositivo Non Raggiungibile';
    if (ovStatus) ovStatus.textContent = `Offline / Errore: ${err.message}`;
    showToast(err.message, 'error');
  }
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function renderDeviceStats() {
  const d = state.device;
  if (!d) return;

  // Panoramica e Header
  setText('ov-name', d.name || '—');
  setText('ov-model', `${d.model || 'LM 37X8'} • OS ${d.os_version || '—'}`);
  setText('ov-wifi', d.wifi?.essid ? `${d.wifi.essid} (${d.wifi.strength ?? '—'}%)` : '—');
  setText('ov-ip', d.wifi?.ip || state.config?.ip || '—');
  setText(
    'ov-av',
    `Lum: ${d.display?.brightness ?? '—'}% (${d.display?.brightness_mode || 'auto'}) • Vol: ${d.audio?.volume ?? '—'}%`
  );

  // Sezione Dispositivo
  setText('dev-name', d.name || '—');
  setText('dev-model', d.model || '—');
  setText('dev-os', d.os_version || '—');
  setText('dev-serial', d.serial_number || '—');
  setText('dev-wifi-ssid', d.wifi?.essid || '—');
  setText('dev-wifi-ip', `${d.wifi?.ip || '—'}`);
  setText('dev-wifi-rssi', d.wifi?.strength !== undefined ? `${d.wifi.strength}%` : '—');
  setText('dev-wifi-mac', d.wifi?.address || '—');

  if (d.display) {
    const br = document.getElementById('disp-brightness');
    const mode = document.getElementById('disp-mode');
    if (br) br.value = d.display.brightness ?? 65;
    setText('disp-brightness-val', d.display.brightness ?? 65);
    if (mode) mode.value = d.display.brightness_mode || 'auto';
  }
  if (d.audio) {
    const vol = document.getElementById('audio-volume');
    if (vol) vol.value = d.audio.volume ?? 45;
    setText('audio-volume-val', d.audio.volume ?? 45);
  }
  if (d.bluetooth) {
    const btAct = document.getElementById('bt-active');
    const btName = document.getElementById('bt-name');
    if (btAct) btAct.checked = Boolean(d.bluetooth.active);
    if (btName) btName.value = d.bluetooth.name || '';
    setText('bt-mac-info', `MAC Bluetooth: ${d.bluetooth.address || '—'}`);
  }
}

function getFirstWidgetId(packageName) {
  const app = state.apps?.[packageName];
  if (!app || !app.widgets) return null;
  const ids = Object.keys(app.widgets);
  return ids[0] || null;
}

function renderAppsList() {
  const miniList = document.getElementById('overview-apps-list');
  const grid = document.getElementById('installed-apps-grid');
  const entries = Object.values(state.apps || {});

  if (entries.length === 0) {
    if (miniList) miniList.innerHTML = '<p class="help-text">Nessuna app letta dal dispositivo.</p>';
    if (grid) grid.innerHTML = '<p class="help-text">Nessuna app rilevata.</p>';
    return;
  }

  if (miniList) {
    miniList.innerHTML = entries
      .map((app) => {
        const wid = Object.keys(app.widgets || {})[0] || '';
        const title = app.widgets?.[wid]?.settings?._title || app.title || app.package;
        return `
          <div class="mini-app-item">
            <div>
              <strong>${escapeHtml(title)}</strong>
              <small style="display:block; color:var(--text-muted)">${escapeHtml(app.package)}</small>
            </div>
            <button type="button" class="btn btn-sm btn-secondary btn-activate-widget" data-pkg="${escapeHtml(app.package)}" data-wid="${escapeHtml(wid)}">
              Mostra
            </button>
          </div>
        `;
      })
      .join('');
  }

  if (grid) {
    grid.innerHTML = entries
      .map((app) => {
        const wid = Object.keys(app.widgets || {})[0] || '';
        const actionsList = Object.keys(app.actions || {});
        return `
          <div class="app-card">
            <div>
              <h4>${escapeHtml(app.title || app.package)} <small>v${escapeHtml(app.version || '1.0')}</small></h4>
              <p class="help-text" style="margin:2px 0;">Package: <code>${escapeHtml(app.package)}</code></p>
              <p class="help-text" style="margin:2px 0;">Widget ID: <code>${escapeHtml(wid)}</code></p>
              <p class="help-text" style="margin:6px 0 0;">
                Azioni: ${actionsList.length ? actionsList.map((a) => `<code>${escapeHtml(a)}</code>`).join(', ') : '<em>Nessuna</em>'}
              </p>
            </div>
            <button type="button" class="btn btn-sm btn-primary btn-activate-widget" data-pkg="${escapeHtml(app.package)}" data-wid="${escapeHtml(wid)}">
              Attiva sullo Schermo
            </button>
          </div>
        `;
      })
      .join('');
  }

  document.querySelectorAll('.btn-activate-widget').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pkg = btn.dataset.pkg;
      const wid = btn.dataset.wid;
      try {
        await apiCall('/api/apps/activate', {
          method: 'PUT',
          body: { packageName: pkg, widgetId: wid }
        });
        showToast(`App ${pkg} mostrata sullo schermo del LaMetric.`, 'success');
        setLedPreview({
          text: pkg.replace('com.lametric.', '').toUpperCase(),
          icon: 'i555',
          caption: `Widget attivo: ${pkg}`
        });
        await refreshLogs();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// ============================================================================
// NOTIFICHE
// ============================================================================
function buildCurrentNotificationPayloadFromForm() {
  const text = document.getElementById('notif-text')?.value?.trim() || 'Notifica';
  const customIcon = document.getElementById('notif-icon-custom')?.value?.trim() || '';
  const icon = customIcon || document.getElementById('notif-icon-select')?.value || 'i2867';
  const priority = document.getElementById('notif-priority')?.value || 'info';
  const icon_type = document.getElementById('notif-icontype')?.value || 'none';
  const cycles = Number(document.getElementById('notif-cycles')?.value ?? 1);
  const lifeTime = Number(document.getElementById('notif-lifetime')?.value || 120000);
  const mode = document.getElementById('notif-frame-mode')?.value || 'text';

  const frames = [{ icon, text }];

  if (mode === 'goal') {
    frames.push({
      icon,
      goalData: {
        start: Number(document.getElementById('notif-goal-start')?.value || 0),
        current: Number(document.getElementById('notif-goal-current')?.value || 50),
        end: Number(document.getElementById('notif-goal-end')?.value || 100),
        unit: document.getElementById('notif-goal-unit')?.value || '%'
      }
    });
  } else if (mode === 'chart') {
    const nums = (document.getElementById('notif-chart-values')?.value || '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    frames.push({ chartData: nums });
  }

  const payload = {
    priority,
    icon_type,
    lifeTime,
    model: {
      cycles,
      frames
    }
  };

  const soundCat = document.getElementById('notif-sound-cat')?.value || 'none';
  const soundId = document.getElementById('notif-sound-id')?.value || '';
  if (soundCat !== 'none' && soundId) {
    payload.model.sound = {
      category: soundCat,
      id: soundId,
      repeat: Number(document.getElementById('notif-sound-repeat')?.value || 1)
    };
  }

  return payload;
}

function updateNotificationJsonPreview() {
  const previewEl = document.getElementById('notif-json-preview');
  if (!previewEl) return;
  try {
    const payload = buildCurrentNotificationPayloadFromForm();
    previewEl.textContent = JSON.stringify(payload, null, 2);
  } catch (err) {
    previewEl.textContent = `// Errore nel form: ${err.message}`;
  }
}

async function refreshNotifications() {
  try {
    const res = await apiCall('/api/notifications');
    state.notifications = res.data || { queue: [], current: {} };
    const listEl = document.getElementById('notifications-queue-list');
    if (!listEl) return;
    const queue = state.notifications.queue || [];

    if (queue.length === 0) {
      listEl.innerHTML = '<p class="help-text">Nessuna notifica in coda sul dispositivo.</p>';
    } else {
      listEl.innerHTML = queue
        .map((n) => {
          const firstFrame = n.model?.frames?.[0] || {};
          return `
            <div class="queue-item">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <div>
                  <strong>ID #${escapeHtml(n.id)}</strong> — <code>${escapeHtml(firstFrame.text || 'Frame barra/grafico')}</code>
                  <small style="display:block; color:var(--text-muted)">
                    Priorità: ${escapeHtml(n.priority)} • Cicli: ${escapeHtml(n.model?.cycles)}
                  </small>
                </div>
                <button type="button" class="btn btn-sm btn-danger-outline btn-del-notif" data-id="${escapeHtml(n.id)}">
                  Rimuovi
                </button>
              </div>
            </div>
          `;
        })
        .join('');

      document.querySelectorAll('.btn-del-notif').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await apiCall(`/api/notifications/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
            showToast(`Notifica #${btn.dataset.id} rimossa dalla coda.`, 'success');
            await refreshNotifications();
            await refreshLogs();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    }
    updateNotificationJsonPreview();
  } catch {
    // Silenzioso se offline all'avvio
  }
}

// ============================================================================
// MY DATA DIY (CON SUPPORTO GOALDATA E ANELLO VERDE 8x8)
// ============================================================================
async function refreshMyDataConfig() {
  const res = await apiCall('/api/mydata/config');
  state.mydata = res.mydata;
  renderMyDataSection();
}

function renderMyDataSection() {
  const md = state.mydata;
  if (!md) return;

  const urlsBox = document.getElementById('mydata-urls-box');
  const infoList =
    md.lanInfo && md.lanInfo.length > 0
      ? md.lanInfo
      : (md.feedUrls || []).map((u) => ({ url: u, ifaceName: '', isRecommended: false }));

  if (urlsBox) {
    urlsBox.innerHTML = infoList
      .map(
        (item) => `
        <div class="url-copy-row ${item.isRecommended ? 'highlight-row' : ''}" style="${item.isRecommended ? 'border-color: #10b981; background: rgba(16, 185, 129, 0.08);' : 'opacity: 0.85;'}">
          <div style="display:flex; flex-direction:column; gap:3px;">
            <div>
              <code>${escapeHtml(item.url)}</code>
              ${item.isRecommended ? '<span class="cap-badge cap-supported" style="margin-left:8px;">⭐ CONSIGLIATO (Stessa rete Wi-Fi)</span>' : ''}
            </div>
            ${item.ifaceName ? `<small style="color:var(--text-muted)">Scheda di rete del PC: <strong>${escapeHtml(item.ifaceName)}</strong></small>` : ''}
          </div>
          <button type="button" class="btn btn-sm ${item.isRecommended ? 'btn-primary' : 'btn-secondary'} btn-copy-url" data-url="${escapeHtml(item.url)}">
            ${item.isRecommended ? '✓ Copia Questo URL' : 'Copia'}
          </button>
        </div>
      `
      )
      .join('');

    document.querySelectorAll('.btn-copy-url').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigator.clipboard?.writeText(btn.dataset.url);
        showToast('URL copiato negli appunti!', 'success');
      });
    });
  }

  setText('mydata-poll-count', md.stats?.pollCount ?? 0);
  setText(
    'mydata-last-poll',
    md.stats?.lastPollAt ? new Date(md.stats.lastPollAt).toLocaleString('it-IT') : 'Mai'
  );
  setText('mydata-last-ip', md.stats?.lastPollIp || '—');

  const pollInt = document.getElementById('mydata-poll-interval');
  const customVal = document.getElementById('mydata-custom-val');
  const dynVars = document.getElementById('mydata-dynamic-vars');
  if (pollInt) pollInt.value = md.recommendedPollIntervalSec || 30;
  if (customVal) customVal.value = md.externalVariables?.custom_val || 'OK';
  if (dynVars) dynVars.checked = Boolean(md.enableDynamicPlaceholders);

  renderMyDataFramesEditor();
  const previewEl = document.getElementById('mydata-json-preview');
  if (previewEl) {
    previewEl.textContent = JSON.stringify(md.renderedPreview, null, 2);
  }
}

function renderMyDataFramesEditor() {
  const container = document.getElementById('mydata-frames-editor');
  if (!container) return;
  const frames = state.mydata?.frames || [];

  container.innerHTML = frames
    .map((f, idx) => {
      const isGoal = Boolean(f.goalData);
      const valStr = isGoal ? String(f.goalData.current ?? '{{antigravity_remaining_num}}') : String(f.text || '');
      return `
      <div class="frame-editor-item" data-idx="${idx}" data-type="${isGoal ? 'goal' : 'text'}">
        <div class="frame-editor-header">
          <div>
            <strong>Schermata #${idx + 1}</strong>
            <span class="cap-badge ${isGoal ? 'cap-supported' : 'cap-setup'}" style="margin-left:8px;">
              ${isGoal ? '🟢 Barra % (goalData)' : '🔤 Testo'}
            </span>
          </div>
          ${
            frames.length > 1
              ? `<button type="button" class="btn btn-sm btn-danger-outline btn-remove-frame" data-idx="${idx}">Rimuovi</button>`
              : ''
          }
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>${isGoal ? 'Valore % (<code>goalData.current</code>)' : 'Testo (<code>text</code>)'}</label>
            <input type="text" class="md-frame-value" data-idx="${idx}" value="${escapeHtml(valStr)}" maxlength="180" />
          </div>
          <div class="form-group">
            <label>Icona (<code>icon</code>)</label>
            <input type="text" class="md-frame-icon" data-idx="${idx}" value="${escapeHtml(f.icon || '{{antigravity_ring_icon}}')}" />
          </div>
          <div class="form-group">
            <label>Durata ms</label>
            <input type="number" class="md-frame-duration" data-idx="${idx}" min="500" max="30000" step="500" value="${escapeHtml(f.duration || 4000)}" />
          </div>
        </div>
      </div>
    `;
    })
    .join('');

  container.querySelectorAll('.btn-remove-frame').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      state.mydata.frames.splice(idx, 1);
      renderMyDataFramesEditor();
    });
  });
}

function collectMyDataFramesFromDom() {
  const items = document.querySelectorAll('.frame-editor-item');
  const frames = [];
  items.forEach((item) => {
    const isGoal = item.dataset.type === 'goal';
    const val = item.querySelector('.md-frame-value')?.value?.trim() || '';
    const icon = item.querySelector('.md-frame-icon')?.value?.trim() || 'i2867';
    const duration = Number(item.querySelector('.md-frame-duration')?.value || 4000);

    if (isGoal) {
      frames.push({
        icon,
        goalData: {
          start: 0,
          current: val || '{{antigravity_remaining_num}}',
          end: 100,
          unit: '%'
        },
        duration
      });
    } else {
      frames.push({ icon, text: val, duration });
    }
  });
  return frames;
}

// ============================================================================
// METRICHE TOKEN ANTIGRAVITY & ANELLO CIRCOLARE VERDE
// ============================================================================
async function refreshAntigravityMetrics(updateSimulator = false) {
  try {
    const res = await apiCall('/api/integrations/antigravity/tokens');
    const m = res.metrics;
    if (!m || !m.available) {
      setText('agy-token-display', 'N/D');
      return;
    }

    state.antigravity = m;

    // 1. Aggiorna l'anello circolare SVG nella Hero Card (r = 60 -> circonferenza = 376.99)
    const circumference = 376.99;
    const pctRem = Math.max(0, Math.min(100, Number(m.percentRemaining ?? 100)));
    const offset = circumference * (1 - pctRem / 100);
    const ringCircle = document.getElementById('agy-ring-circle');
    if (ringCircle) {
      ringCircle.style.strokeDashoffset = String(offset.toFixed(2));
      ringCircle.style.stroke = pctRem >= 25 ? '#00e676' : pctRem >= 10 ? '#fbbf24' : '#f87171';
    }

    setText('agy-hero-remaining-pct', `${pctRem}%`);

    // 2. Aggiorna l'anteprima dell'icona 8x8 PNG inviata al LaMetric
    const iconImg = document.getElementById('agy-8x8-icon-img');
    if (iconImg && m.ringIconDataUri) {
      iconImg.src = m.ringIconDataUri;
    }

    // 3. Aggiorna i 3 box principali: % Rimanente, Token Oggi, Token Totali
    setText('agy-card-remaining', `${pctRem}%`);
    setText(
      'agy-card-used-sub',
      m.quotaLabel ? m.quotaLabel : `Usato oggi: ${m.percentUsed}% del budget`
    );

    setText('agy-token-today', m.formatted.today);
    setText('agy-token-session', `Sessione attiva: ${m.formatted.session} (${m.todayTokens.toLocaleString('it-IT')} token)`);
    setText('agy-token-total', `${m.formatted.total} (${m.totalTokens.toLocaleString('it-IT')})`);
    setText('agy-token-display', m.formatted.displayShort);

    // 4. Sincronizza input quota e interruttore notifica fine lavoro
    const quotaInput = document.getElementById('agy-quota-input');
    if (quotaInput && m.quotaPercent !== undefined) {
      quotaInput.value = String(m.quotaPercent);
    }
    const notifyFinishChk = document.getElementById('agy-notify-finish');
    if (notifyFinishChk && typeof m.notifyOnFinish === 'boolean') {
      notifyFinishChk.checked = m.notifyOnFinish;
    }

    // 5. Se richiesto (es. all'avvio o al cambio budget), mostra subito sul simulatore LED 37x8
    if (updateSimulator) {
      state.ledPreview.agyCycleIndex = 0;
      cycleAntigravityPreview(false);
    }
  } catch {
    // Silenzioso
  }
}

// ============================================================================
// MICROSOFT TO DO & ETF VANGUARD LIFESTRATEGY 60% (VNGA60.MI)
// ============================================================================
async function refreshTodoSummary() {
  try {
    const res = await apiCall('/api/integrations/todo');
    const todo = res.todo;
    if (!todo) return;

    const badge = document.getElementById('todo-status-badge');
    if (badge) {
      badge.textContent = todo.available ? 'Connesso al PC' : 'Non trovato';
      badge.className = `cap-badge ${todo.available ? 'cap-supported' : 'cap-setup'}`;
    }

    const todayBox = document.getElementById('todo-today-list');
    if (todayBox) {
      if (!todo.todayTasks || todo.todayTasks.length === 0) {
        todayBox.innerHTML = '<span style="color:var(--text-muted)">Nessun impegno per oggi 🎉</span>';
      } else {
        todayBox.innerHTML = todo.todayTasks
          .map(
            (t) =>
              `<div style="margin-bottom:4px;">• <strong>${escapeHtml(t.title)}</strong> ${
                t.isOverdue ? '<small style="color:#fbbf24">(in scadenza)</small>' : ''
              }</div>`
          )
          .join('');
      }
    }

    const upBox = document.getElementById('todo-upcoming-list');
    if (upBox) {
      if (!todo.upcomingTasks || todo.upcomingTasks.length === 0) {
        upBox.innerHTML = '<span style="color:var(--text-muted)">Nessun impegno nei prossimi giorni</span>';
      } else {
        upBox.innerHTML = todo.upcomingTasks
          .map(
            (t) =>
              `<div style="margin-bottom:4px;">• <code>${escapeHtml(t.dueDateFormatted)}</code> <strong>${escapeHtml(
                t.title
              )}</strong></div>`
          )
          .join('');
      }
    }

    if (todo.settings) {
      const hrToggle = document.getElementById('todo-hourly-toggle');
      const upToggle = document.getElementById('todo-upcoming-toggle');
      const mHr = document.getElementById('todo-morning-hour');
      const eHr = document.getElementById('todo-evening-hour');
      if (hrToggle) hrToggle.checked = Boolean(todo.settings.hourlyTodayEnabled);
      if (upToggle) upToggle.checked = Boolean(todo.settings.dailyUpcomingEnabled);
      if (mHr) mHr.value = todo.settings.morningHour ?? 10;
      if (eHr) eHr.value = todo.settings.eveningHour ?? 20;
    }
  } catch {
    // Silenzioso
  }
}

async function refreshEtfQuote() {
  try {
    const res = await apiCall('/api/integrations/etf');
    const q = res.etf;
    if (!q) return;

    setText('etf-price', `${q.price.toFixed(2)} €`);
    setText('etf-prev-close', `Chiusura prec.: ${q.previousClose.toFixed(2)} €`);

    const chgEl = document.getElementById('etf-change');
    if (chgEl) {
      chgEl.textContent = q.formatted.changePct;
      chgEl.style.color = q.isPositive ? '#6ee7b7' : '#fca5a5';
    }

    const iconImg = document.getElementById('etf-icon-img');
    if (iconImg && q.iconDataUri) {
      iconImg.src = q.iconDataUri;
    }
  } catch {
    // Silenzioso
  }
}

// ============================================================================
// REGISTRO LOG LOCALE
// ============================================================================
async function refreshLogs() {
  const level = document.getElementById('log-filter-level')?.value || 'ALL';
  const category = document.getElementById('log-filter-category')?.value || 'ALL';
  const res = await apiCall(
    `/api/logs?level=${encodeURIComponent(level)}&category=${encodeURIComponent(category)}`
  );
  state.logs = res.logs || [];

  const container = document.getElementById('logs-table-container');
  if (!container) return;
  if (state.logs.length === 0) {
    container.innerHTML = '<p class="help-text">Nessuna voce nel registro per i filtri selezionati.</p>';
    return;
  }

  container.innerHTML = state.logs
    .map(
      (entry) => `
      <div class="log-entry">
        <div class="log-meta">
          <span class="log-level log-${escapeHtml(entry.level)}">${escapeHtml(entry.level)}</span>
          <span class="status-tag">${escapeHtml(entry.category)}</span>
          <small style="color:var(--text-muted)">${escapeHtml(new Date(entry.timestamp).toLocaleString('it-IT'))}</small>
        </div>
        <div>${escapeHtml(entry.message)}</div>
        ${
          entry.details
            ? `<pre class="code-block" style="margin-top:4px; padding:6px; font-size:0.76rem;">${escapeHtml(
                JSON.stringify(entry.details)
              )}</pre>`
            : ''
        }
      </div>
    `
    )
    .join('');
}

// ============================================================================
// GESTIONE EVENTI E PULSANTI
// ============================================================================
function bindEventListeners() {
  const toggleDemo = async (newDemoValue) => {
    try {
      const res = await apiCall('/api/config/connection', {
        method: 'POST',
        body: { demoMode: Boolean(newDemoValue) }
      });
      state.config = res.config;
      applyConfigToForms();
      showToast(
        state.config.demoMode
          ? 'Modalità Demo attivata: nessun comando reale verrà inviato.'
          : 'Modalità Reale attivata: connessione diretta al LaMetric sulla LAN.',
        'info'
      );
      await refreshDeviceAndApps();
      await refreshNotifications();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  document.getElementById('header-demo-toggle')?.addEventListener('change', (e) => {
    toggleDemo(e.target.checked);
  });
  document.getElementById('btn-toggle-demo-banner')?.addEventListener('click', () => {
    toggleDemo(false);
  });

  document.getElementById('btn-quick-refresh')?.addEventListener('click', async () => {
    await Promise.all([
      refreshDeviceAndApps(),
      refreshNotifications(),
      refreshMyDataConfig(),
      refreshAntigravityMetrics(true),
      refreshLogs()
    ]);
    showToast('Dati dispositivo e token aggiornati.', 'success');
  });

  document.getElementById('btn-cycle-agy-preview')?.addEventListener('click', () => {
    cycleAntigravityPreview(true);
  });

  const verifyConnectionWithAutoSave = async () => {
    const ipVal = document.getElementById('cfg-ip')?.value?.trim();
    const apiKeyVal = document.getElementById('cfg-apikey')?.value?.trim();
    const [protocol, portStr] = (document.getElementById('cfg-protocol')?.value || 'http:8080').split(':');

    if (apiKeyVal || (ipVal && ipVal !== (state.config?.ip || ''))) {
      const body = {
        ip: ipVal,
        protocol,
        port: Number(portStr),
        timeoutMs: Number(document.getElementById('cfg-timeout')?.value || 5000),
        persistSecrets: document.getElementById('cfg-persist-secrets')?.checked ?? true,
        demoMode: document.getElementById('cfg-demo-mode')?.checked ?? false
      };
      if (apiKeyVal) {
        body.apiKey = apiKeyVal;
      }
      try {
        const res = await apiCall('/api/config/connection', { method: 'POST', body });
        state.config = res.config;
        const apiKeyInput = document.getElementById('cfg-apikey');
        if (apiKeyInput) apiKeyInput.value = '';
        applyConfigToForms();
        showToast('Credenziali inserite salvate automaticamente.', 'success');
      } catch (err) {
        showToast(`Errore nel salvataggio: ${err.message}`, 'error');
        return;
      }
    }
    await refreshDeviceAndApps();
    await refreshLogs();
  };

  document.getElementById('btn-ov-verify')?.addEventListener('click', verifyConnectionWithAutoSave);
  document.getElementById('btn-verify-conn')?.addEventListener('click', verifyConnectionWithAutoSave);

  // Salvataggio Connessione & Credenziali
  document.getElementById('device-conn-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const [protocol, portStr] = document.getElementById('cfg-protocol').value.split(':');
    const body = {
      ip: document.getElementById('cfg-ip').value.trim(),
      protocol,
      port: Number(portStr),
      timeoutMs: Number(document.getElementById('cfg-timeout').value || 5000),
      persistSecrets: document.getElementById('cfg-persist-secrets').checked,
      demoMode: document.getElementById('cfg-demo-mode').checked,
      apiKey: document.getElementById('cfg-apikey').value
    };
    try {
      const res = await apiCall('/api/config/connection', { method: 'POST', body });
      state.config = res.config;
      document.getElementById('cfg-apikey').value = '';
      applyConfigToForms();
      showToast('Configurazione connessione salvata in modo sicuro.', 'success');
      await refreshDeviceAndApps();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-clear-apikey')?.addEventListener('click', async () => {
    const ok = await askConfirmation('Vuoi rimuovere la Device API Key salvata localmente?');
    if (!ok) return;
    const res = await apiCall('/api/config/connection', {
      method: 'POST',
      body: { clearApiKey: true }
    });
    state.config = res.config;
    applyConfigToForms();
    showToast('Device API Key rimossa.', 'info');
    await refreshLogs();
  });

  // Slider Display & Audio
  document.getElementById('disp-brightness')?.addEventListener('input', (e) => {
    setText('disp-brightness-val', e.target.value);
  });
  document.getElementById('audio-volume')?.addEventListener('input', (e) => {
    setText('audio-volume-val', e.target.value);
  });

  document.getElementById('display-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const brightness = Number(document.getElementById('disp-brightness').value);
    const brightness_mode = document.getElementById('disp-mode').value;
    const ok = await askConfirmation(
      `Confermi la modifica della luminosità display (${brightness}%, modalità ${brightness_mode})?`
    );
    if (!ok) return;
    try {
      await apiCall('/api/device/display', { method: 'PUT', body: { brightness, brightness_mode } });
      showToast('Luminosità display aggiornata.', 'success');
      await refreshDeviceAndApps();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('audio-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const volume = Number(document.getElementById('audio-volume').value);
    const ok = await askConfirmation(`Confermi la modifica del volume altoparlante al ${volume}%?`);
    if (!ok) return;
    try {
      await apiCall('/api/device/audio', { method: 'PUT', body: { volume } });
      showToast(`Volume impostato a ${volume}%.`, 'success');
      await refreshDeviceAndApps();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('bluetooth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const active = document.getElementById('bt-active').checked;
    const name = document.getElementById('bt-name').value.trim();
    const ok = await askConfirmation(
      `Confermi la modifica dello stato Bluetooth (${active ? 'Attivo' : 'Disattivato'}) sul LaMetric?`
    );
    if (!ok) return;
    try {
      await apiCall('/api/device/bluetooth', { method: 'PUT', body: { active, name } });
      showToast('Impostazioni Bluetooth aggiornate.', 'success');
      await refreshDeviceAndApps();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Pulsanti Notifica di Prova
  const sendTestNotification = async () => {
    try {
      const res = await apiCall('/api/notifications/test', { method: 'POST' });
      setLedPreview({
        text: 'CONNESSIONE PC OK!',
        icon: 'i2867',
        caption: res.demoMode ? '[DEMO] Notifica di prova simulata' : 'Notifica di prova inviata al LaMetric'
      });
      showToast('Notifica di prova inviata con successo!', 'success');
      await refreshNotifications();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  document.getElementById('btn-header-test-notif')?.addEventListener('click', sendTestNotification);
  document.getElementById('btn-quick-test')?.addEventListener('click', sendTestNotification);
  document.getElementById('btn-notif-section-test')?.addEventListener('click', sendTestNotification);

  // Form Notifica Rapida in Home
  document.getElementById('quick-notif-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = document.getElementById('quick-notif-text').value.trim();
    const icon = document.getElementById('quick-notif-icon').value;
    const cycles = Number(document.getElementById('quick-notif-cycles').value);
    try {
      await apiCall('/api/notifications', {
        method: 'POST',
        body: {
          priority: 'info',
          icon_type: 'info',
          lifeTime: 120000,
          model: { cycles, frames: [{ icon, text }] }
        }
      });
      setLedPreview({ text, icon, caption: `Messaggio inviato: "${text}"` });
      showToast('Messaggio inviato al LaMetric!', 'success');
      await refreshNotifications();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Selettore categoria suono in Notifiche
  document.getElementById('notif-sound-cat')?.addEventListener('change', (e) => {
    const cat = e.target.value;
    const soundSelect = document.getElementById('notif-sound-id');
    const repeatInput = document.getElementById('notif-sound-repeat');
    if (cat === 'none') {
      if (soundSelect) {
        soundSelect.disabled = true;
        soundSelect.innerHTML = '<option value="">—</option>';
      }
      if (repeatInput) repeatInput.disabled = true;
    } else {
      if (soundSelect) {
        soundSelect.disabled = false;
        const list = state.meta?.officialSounds?.[cat] || [];
        soundSelect.innerHTML = list.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      }
      if (repeatInput) repeatInput.disabled = false;
    }
    updateNotificationJsonPreview();
  });

  document.getElementById('notif-frame-mode')?.addEventListener('change', (e) => {
    const mode = e.target.value;
    document.getElementById('notif-goal-fields')?.classList.toggle('hidden', mode !== 'goal');
    document.getElementById('notif-chart-fields')?.classList.toggle('hidden', mode !== 'chart');
    updateNotificationJsonPreview();
  });

  document.getElementById('full-notif-form')?.addEventListener('input', updateNotificationJsonPreview);

  document.getElementById('btn-preview-notif-led')?.addEventListener('click', () => {
    const payload = buildCurrentNotificationPayloadFromForm();
    const f0 = payload.model.frames[0] || {};
    const f1 = payload.model.frames[1] || {};
    setLedPreview({
      text: f0.text || 'NOTIFICA',
      icon: f0.icon || 'i2867',
      goalData: f1.goalData || null,
      chartData: f1.chartData || null,
      caption: 'Simulazione anteprima notifica'
    });
    showToast('Anteprima caricata sul display 37×8 in alto.', 'info');
  });

  document.getElementById('full-notif-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const payload = buildCurrentNotificationPayloadFromForm();
      await apiCall('/api/notifications', { method: 'POST', body: payload });
      const f0 = payload.model.frames[0] || {};
      setLedPreview({ text: f0.text, icon: f0.icon, caption: `Notifica inviata (${payload.priority})` });
      showToast('Notifica inviata al LaMetric!', 'success');
      await refreshNotifications();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-refresh-notifs')?.addEventListener('click', refreshNotifications);

  // Navigazione App Prev / Next
  const switchAppDir = async (direction) => {
    try {
      await apiCall('/api/apps/switch', { method: 'PUT', body: { direction } });
      showToast(`Passaggio all'app ${direction === 'prev' ? 'precedente' : 'successiva'} completato.`, 'success');
      await refreshDeviceAndApps();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  document.getElementById('btn-ov-prev-app')?.addEventListener('click', () => switchAppDir('prev'));
  document.getElementById('btn-ov-next-app')?.addEventListener('click', () => switchAppDir('next'));
  document.getElementById('btn-apps-prev')?.addEventListener('click', () => switchAppDir('prev'));
  document.getElementById('btn-apps-next')?.addEventListener('click', () => switchAppDir('next'));
  document.getElementById('btn-apps-refresh')?.addEventListener('click', refreshDeviceAndApps);

  // Azioni rapide App (Radio, Timer, Cronometro, Meteo)
  document.querySelectorAll('.app-action-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pkg = btn.dataset.pkg;
      const actionId = btn.dataset.action;
      const confirmMsg = btn.dataset.confirm;

      const ok = await askConfirmation(confirmMsg);
      if (!ok) return;

      const wid = getFirstWidgetId(pkg);
      if (!wid) {
        showToast(`L'app ${pkg} non risulta installata o rilevata sul dispositivo.`, 'error');
        return;
      }

      try {
        await apiCall('/api/apps/action', {
          method: 'POST',
          body: { packageName: pkg, widgetId: wid, id: actionId, params: {}, activate: true }
        });
        setLedPreview({ text: actionId.toUpperCase(), icon: 'i87', caption: `Azione eseguita: ${actionId}` });
        showToast(`Azione "${actionId}" inviata a ${pkg}.`, 'success');
        await refreshLogs();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  // Configurazione Timer
  document.getElementById('timer-config-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const duration = Number(document.getElementById('timer-seconds').value);
    const start_now = document.getElementById('timer-start-now').checked;
    const ok = await askConfirmation(`Vuoi configurare il timer a ${duration} secondi?`);
    if (!ok) return;
    const wid = getFirstWidgetId('com.lametric.countdown');
    if (!wid) {
      showToast('App Timer (com.lametric.countdown) non trovata.', 'error');
      return;
    }
    try {
      await apiCall('/api/apps/action', {
        method: 'POST',
        body: {
          packageName: 'com.lametric.countdown',
          widgetId: wid,
          id: 'countdown.configure',
          params: { duration, start_now },
          activate: true
        }
      });
      setLedPreview({ text: `TIMER ${duration}S`, icon: 'i87', caption: 'Timer configurato' });
      showToast(`Timer impostato a ${duration} secondi.`, 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Configurazione Sveglia e Quadrante Orologio
  document.getElementById('clock-alarm-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const time = document.getElementById('alarm-time').value.trim();
    const enabled = document.getElementById('alarm-enabled').checked;
    const wake_with_radio = document.getElementById('alarm-radio').checked;
    const ok = await askConfirmation(
      `Confermi la modifica della sveglia (${enabled ? 'Attiva alle ' + time : 'Disattivata'})?`
    );
    if (!ok) return;
    const wid = getFirstWidgetId('com.lametric.clock');
    if (!wid) {
      showToast('App Orologio (com.lametric.clock) non trovata.', 'error');
      return;
    }
    try {
      await apiCall('/api/apps/action', {
        method: 'POST',
        body: {
          packageName: 'com.lametric.clock',
          widgetId: wid,
          id: 'clock.alarm',
          params: { enabled, time, wake_with_radio },
          activate: true
        }
      });
      setLedPreview({ text: `SVEGLIA ${time}`, icon: 'i87', caption: 'Sveglia aggiornata' });
      showToast('Impostazioni sveglia applicate.', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-apply-clockface')?.addEventListener('click', async () => {
    const type = document.getElementById('clockface-type').value;
    const ok = await askConfirmation(`Confermi il cambio del quadrante orologio in "${type}"?`);
    if (!ok) return;
    const wid = getFirstWidgetId('com.lametric.clock');
    if (!wid) return;
    try {
      await apiCall('/api/apps/action', {
        method: 'POST',
        body: {
          packageName: 'com.lametric.clock',
          widgetId: wid,
          id: 'clock.clockface',
          params: { type },
          activate: true
        }
      });
      showToast('Quadrante orologio aggiornato.', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // My Data DIY
  document.getElementById('btn-add-mydata-frame')?.addEventListener('click', () => {
    state.mydata.frames = collectMyDataFramesFromDom();
    if (state.mydata.frames.length >= 20) {
      showToast('Massimo 20 frame consentiti da My Data DIY.', 'error');
      return;
    }
    state.mydata.frames.push({ icon: '{{antigravity_ring_icon}}', text: 'OGGI {{antigravity_today}}', duration: 4000 });
    renderMyDataFramesEditor();
  });

  document.getElementById('btn-save-mydata')?.addEventListener('click', async () => {
    try {
      const frames = collectMyDataFramesFromDom();
      const recommendedPollIntervalSec = Number(document.getElementById('mydata-poll-interval')?.value || 30);
      const custom_val = document.getElementById('mydata-custom-val')?.value || 'OK';
      const enableDynamicPlaceholders = document.getElementById('mydata-dynamic-vars')?.checked ?? true;

      const res = await apiCall('/api/mydata/config', {
        method: 'POST',
        body: { frames, recommendedPollIntervalSec, custom_val, enableDynamicPlaceholders }
      });
      state.mydata = res.mydata;
      renderMyDataSection();
      showToast('Feed JSON My Data DIY aggiornato e pubblicato!', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-preview-mydata-led')?.addEventListener('click', () => {
    cycleAntigravityPreview(true);
    showToast('Anteprima frame My Data DIY mostrata sul display LED sopra.', 'info');
  });

  // Indicator App Local Push
  document.getElementById('indicator-push-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiCall('/api/config/indicator', {
        method: 'POST',
        body: {
          packageName: document.getElementById('ind-package').value.trim(),
          widgetId: document.getElementById('ind-widget').value.trim(),
          accessToken: document.getElementById('ind-token').value
        }
      });
      state.config = res.config;
      document.getElementById('ind-token').value = '';
      applyConfigToForms();
      showToast('Configurazione Indicator App salvata.', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-push-indicator-now')?.addEventListener('click', async () => {
    try {
      await apiCall('/api/mydata/push-indicator', { method: 'POST' });
      showToast('Frame inviati via Local Push all’Indicator App!', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Integrazioni: Zapier & Home Assistant
  document.getElementById('zapier-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiCall('/api/config/integrations', {
        method: 'POST',
        body: {
          zapier: {
            enabled: document.getElementById('zapier-enabled').checked,
            webhookUrl: document.getElementById('zapier-webhook-url').value,
            incomingToken: document.getElementById('zapier-incoming-token').value
          }
        }
      });
      state.config = res.config;
      document.getElementById('zapier-webhook-url').value = '';
      document.getElementById('zapier-incoming-token').value = '';
      applyConfigToForms();
      showToast('Configurazione modulo Zapier salvata.', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-test-zapier')?.addEventListener('click', async () => {
    try {
      const res = await apiCall('/api/integrations/zapier/test', {
        method: 'POST',
        body: { message: 'Test da Dashboard LaMetric Pre-2022', icon: 'i2867' }
      });
      showToast(res.message || 'Webhook di test inviato a Zapier!', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-clear-zapier')?.addEventListener('click', async () => {
    const ok = await askConfirmation('Vuoi cancellare gli URL e i token salvati per Zapier?');
    if (!ok) return;
    const res = await apiCall('/api/config/integrations', {
      method: 'POST',
      body: { zapier: { enabled: false, clearSecrets: true } }
    });
    state.config = res.config;
    applyConfigToForms();
    showToast('Segreti Zapier rimossi e modulo disabilitato.', 'info');
    await refreshLogs();
  });

  document.getElementById('ha-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await apiCall('/api/config/integrations', {
        method: 'POST',
        body: {
          homeAssistant: {
            enabled: document.getElementById('ha-enabled').checked,
            baseUrl: document.getElementById('ha-base-url').value.trim(),
            entityId: document.getElementById('ha-entity-id').value.trim(),
            accessToken: document.getElementById('ha-access-token').value
          }
        }
      });
      state.config = res.config;
      document.getElementById('ha-access-token').value = '';
      applyConfigToForms();
      showToast('Configurazione modulo Home Assistant salvata.', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  const syncHa = async (notifyDevice) => {
    try {
      const res = await apiCall('/api/integrations/ha/sync', {
        method: 'POST',
        body: { notifyDevice }
      });
      showToast(`Valore letto (${res.formattedState}) e aggiornato in {{ha_state}}!`, 'success');
      await refreshMyDataConfig();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  document.getElementById('btn-sync-ha')?.addEventListener('click', () => syncHa(false));
  document.getElementById('btn-sync-ha-notify')?.addEventListener('click', () => syncHa(true));

  // Modulo Google Antigravity Token & Quota
  document.getElementById('btn-agy-refresh')?.addEventListener('click', async () => {
    await refreshAntigravityMetrics(true);
    await refreshMyDataConfig();
    showToast('Metriche token Antigravity e anello verde aggiornati.', 'success');
  });

  document.querySelectorAll('.btn-agy-preset').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pct = Number(btn.dataset.pct);
      const label = btn.dataset.label;
      const input = document.getElementById('agy-quota-input');
      if (input) input.value = pct;
      try {
        await apiCall('/api/integrations/antigravity/settings', {
          method: 'POST',
          body: { mode: 'quota', quotaPercent: pct, quotaLabel: label }
        });
        await refreshAntigravityMetrics(true);
        await refreshMyDataConfig();
        showToast(`Quota ${label} impostata al ${pct}% e sincronizzata con l'anello verde!`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  document.getElementById('btn-save-quota')?.addEventListener('click', async () => {
    const pct = Number(document.getElementById('agy-quota-input')?.value || 98);
    try {
      await apiCall('/api/integrations/antigravity/settings', {
        method: 'POST',
        body: { mode: 'quota', quotaPercent: pct, quotaLabel: `Quota impostata (${pct}%)` }
      });
      await refreshAntigravityMetrics(true);
      await refreshMyDataConfig();
      showToast(`Quota impostata al ${pct}%!`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-agy-notify')?.addEventListener('click', async () => {
    try {
      const res = await apiCall('/api/integrations/antigravity/notify', { method: 'POST' });
      const m = res.metrics || state.antigravity;
      if (m) {
        setLedPreview({
          text: `${m.percentRemaining}%`,
          customIconGrid: m.ringHexGrid || null,
          goalData: { start: 0, current: m.percentRemaining, end: 100, unit: '%' },
          caption: `Inviato al LaMetric: ${res.text}`
        });
      }
      showToast(`Inviato al LaMetric: ${res.text}`, 'success');
      await refreshNotifications();
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  const applyAntigravityPresetToMyData = async () => {
    try {
      const res = await apiCall('/api/integrations/antigravity/add-to-mydata', { method: 'POST' });
      state.mydata = res.mydata;
      renderMyDataSection();
      showToast(
        'Preset 4 Frame (Token Antigravity + ETF VNGA60.MI) salvato in My Data DIY!',
        'success'
      );
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  document.getElementById('btn-agy-add-mydata')?.addEventListener('click', applyAntigravityPresetToMyData);
  document.getElementById('btn-reset-agy-preset')?.addEventListener('click', applyAntigravityPresetToMyData);

  // Interruttore e test notifica fine lavoro Antigravity
  document.getElementById('agy-notify-finish')?.addEventListener('change', async (e) => {
    try {
      await apiCall('/api/integrations/antigravity/settings', {
        method: 'POST',
        body: { notifyOnFinish: e.target.checked }
      });
      showToast(
        e.target.checked
          ? 'Avviso automatico attivato: il LaMetric ti avviserà appena Antigravity finisce di lavorare!'
          : 'Avviso automatico di fine lavoro disattivato.',
        'info'
      );
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-test-agy-finish')?.addEventListener('click', async () => {
    try {
      const res = await apiCall('/api/integrations/antigravity/task-finished', {
        method: 'POST',
        body: { message: 'AGY HA FINITO! CONTROLLA IL PC' }
      });
      setLedPreview({
        text: res.text || 'AGY HA FINITO!',
        customIconGrid: state.antigravity?.ringHexGrid || null,
        caption: `Notifica inviata: ${res.text}`
      });
      showToast('Avviso "AGY HA FINITO! CONTROLLA IL PC" inviato al LaMetric!', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Microsoft To Do Event Listeners
  document.getElementById('btn-todo-refresh')?.addEventListener('click', async () => {
    await refreshTodoSummary();
    showToast('Elenco impegni Microsoft To Do aggiornato.', 'success');
  });

  const saveTodoSettings = async () => {
    try {
      const hourlyTodayEnabled = document.getElementById('todo-hourly-toggle')?.checked ?? true;
      const dailyUpcomingEnabled = document.getElementById('todo-upcoming-toggle')?.checked ?? true;
      const morningHour = Number(document.getElementById('todo-morning-hour')?.value ?? 10);
      const eveningHour = Number(document.getElementById('todo-evening-hour')?.value ?? 20);
      await apiCall('/api/integrations/todo/settings', {
        method: 'POST',
        body: { hourlyTodayEnabled, dailyUpcomingEnabled, morningHour, eveningHour }
      });
      await refreshTodoSummary();
      showToast('Programmazione oraria Microsoft To Do salvata!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  document.getElementById('btn-todo-save-settings')?.addEventListener('click', saveTodoSettings);
  document.getElementById('todo-hourly-toggle')?.addEventListener('change', saveTodoSettings);
  document.getElementById('todo-upcoming-toggle')?.addEventListener('change', saveTodoSettings);

  document.getElementById('btn-todo-notify-today')?.addEventListener('click', async () => {
    try {
      const res = await apiCall('/api/integrations/todo/notify-today', { method: 'POST' });
      const firstTitle = res.summary?.formatted?.firstToday || 'IMPEGNI OGGI';
      setLedPreview({
        text: firstTitle.toUpperCase(),
        icon: 'i120',
        caption: `Microsoft To Do (Oggi): ${firstTitle}`
      });
      showToast('Impegni di oggi inviati al display del LaMetric!', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-todo-notify-upcoming')?.addEventListener('click', async () => {
    try {
      const res = await apiCall('/api/integrations/todo/notify-upcoming', { method: 'POST' });
      const firstUp = res.summary?.formatted?.firstUpcoming || 'PROSSIMI GIORNI';
      setLedPreview({
        text: firstUp.toUpperCase(),
        icon: 'i87',
        caption: `Microsoft To Do (Prossimi Giorni): ${firstUp}`
      });
      showToast('Impegni dei giorni successivi inviati al LaMetric!', 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // ETF Vanguard LifeStrategy 60% (VNGA60.MI) Event Listeners
  document.getElementById('btn-etf-refresh')?.addEventListener('click', async () => {
    await refreshEtfQuote();
    await refreshMyDataConfig();
    showToast('Quotazione VNGA60.MI aggiornata da Borsa Italiana!', 'success');
  });

  document.getElementById('btn-etf-notify')?.addEventListener('click', async () => {
    try {
      const res = await apiCall('/api/integrations/etf/notify', { method: 'POST' });
      const disp = res.quote?.formatted?.displayLaMetric || 'VNGA60';
      setLedPreview({
        text: disp,
        icon: 'i34',
        caption: `ETF inviato al LaMetric: ${res.quote?.formatted?.displayFull || disp}`
      });
      showToast(`Quotazione VNGA60 (${res.quote?.formatted?.displayFull}) inviata al LaMetric!`, 'success');
      await refreshLogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Filtri e pulsanti Log
  document.getElementById('log-filter-level')?.addEventListener('change', refreshLogs);
  document.getElementById('log-filter-category')?.addEventListener('change', refreshLogs);
  document.getElementById('btn-refresh-logs')?.addEventListener('click', refreshLogs);

  document.getElementById('btn-export-logs')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lametric-dashboard-logs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('btn-clear-logs')?.addEventListener('click', async () => {
    const ok = await askConfirmation('Vuoi svuotare il registro locale delle operazioni?');
    if (!ok) return;
    await apiCall('/api/logs', { method: 'DELETE' });
    await refreshLogs();
    showToast('Registro locale svuotato.', 'info');
  });
}

document.addEventListener('DOMContentLoaded', initDashboard);
