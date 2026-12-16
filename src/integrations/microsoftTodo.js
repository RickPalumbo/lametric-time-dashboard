/**
 * Integrazione Microsoft To Do per LaMetric TIME (Pre-2022).
 *
 * Legge direttamente in modalità sola lettura (readOnly) il database SQLite locale
 * dell'app ufficiale Microsoft To Do di Windows:
 *   %LOCALAPPDATA%\Packages\Microsoft.Todos_8wekyb3d8bbwe\LocalState\AccountsRoot\*\todosqlite.db
 *
 * Include inoltre uno scheduler automatico che:
 * 1. Ogni ora (al minuto :00) mostra sul LaMetric gli impegni della giornata (o in arretrato).
 * 2. Alle 10:00 di mattina e alle 20:00 di sera mostra sul LaMetric gli impegni dei giorni successivi.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const logger = require('../services/logger');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const TODO_SETTINGS_FILE = path.join(DATA_DIR, 'todo-settings.json');

function loadDatabaseSync() {
  try {
    return require('node:sqlite').DatabaseSync || null;
  } catch {
    return null;
  }
}

function findMicrosoftTodoDbPath() {
  if (process.env.MS_TODO_DB_PATH && fs.existsSync(process.env.MS_TODO_DB_PATH)) {
    return process.env.MS_TODO_DB_PATH;
  }

  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const packagesDir = path.join(localAppData, 'Packages');
  if (!fs.existsSync(packagesDir)) return null;

  try {
    const pkgFolders = fs
      .readdirSync(packagesDir)
      .filter((name) => name.startsWith('Microsoft.Todos_'));

    for (const pkg of pkgFolders) {
      const localStateDir = path.join(packagesDir, pkg, 'LocalState');
      if (!fs.existsSync(localStateDir)) continue;

      const found = searchDbRecursive(localStateDir);
      if (found) return found;
    }
  } catch {
    // Ignora errori permessi
  }
  return null;
}

function searchDbRecursive(dir) {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    let bestPath = null;
    let bestMtime = 0;

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const sub = searchDbRecursive(fullPath);
        if (sub) {
          const stat = fs.statSync(sub);
          if (stat.mtimeMs > bestMtime) {
            bestMtime = stat.mtimeMs;
            bestPath = sub;
          }
        }
      } else if (entry.name === 'todosqlite.db') {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs > bestMtime) {
          bestMtime = stat.mtimeMs;
          bestPath = fullPath;
        }
      }
    }
    return bestPath;
  } catch {
    return null;
  }
}

function formatShortDateIt(isoDateStr) {
  if (!isoDateStr) return '';
  const parts = String(isoDateStr).slice(0, 10).split('-');
  if (parts.length !== 3) return isoDateStr;
  return `${parts[2]}/${parts[1]}`;
}

function cleanTextForLaMetric(str) {
  return String(str || '')
    .replace(/\s+/g, ' ')
    .trim();
}

class MicrosoftTodoService {
  constructor() {
    this.settings = {
      hourlyTodayEnabled: true,
      dailyUpcomingEnabled: true,
      morningHour: 10, // 10:00 di mattina
      eveningHour: 20, // 20:00 di sera
      includeOverdueInToday: true,
      includeNoDateInToday: false
    };
    this.lastHourlyTriggerKey = null;
    this.lastUpcomingTriggerKey = null;
    this.schedulerInterval = null;
    this._loadSettings();
  }

  _loadSettings() {
    try {
      if (fs.existsSync(TODO_SETTINGS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(TODO_SETTINGS_FILE, 'utf8'));
        this.settings = { ...this.settings, ...parsed };
      }
    } catch {
      // Usa default
    }
  }

  updateSettings(partial = {}) {
    if (typeof partial.hourlyTodayEnabled === 'boolean') {
      this.settings.hourlyTodayEnabled = partial.hourlyTodayEnabled;
    }
    if (typeof partial.dailyUpcomingEnabled === 'boolean') {
      this.settings.dailyUpcomingEnabled = partial.dailyUpcomingEnabled;
    }
    if (partial.morningHour !== undefined) {
      const h = Number(partial.morningHour);
      if (Number.isInteger(h) && h >= 0 && h <= 23) this.settings.morningHour = h;
    }
    if (partial.eveningHour !== undefined) {
      const h = Number(partial.eveningHour);
      if (Number.isInteger(h) && h >= 0 && h <= 23) this.settings.eveningHour = h;
    }
    if (typeof partial.includeOverdueInToday === 'boolean') {
      this.settings.includeOverdueInToday = partial.includeOverdueInToday;
    }
    if (typeof partial.includeNoDateInToday === 'boolean') {
      this.settings.includeNoDateInToday = partial.includeNoDateInToday;
    }

    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(TODO_SETTINGS_FILE, JSON.stringify(this.settings, null, 2), 'utf8');
    } catch {}

    return this.getTasksSummary();
  }

  /**
   * Legge le attività attive dal database SQLite locale di Microsoft To Do.
   */
  getTasksSummary() {
    const dbPath = findMicrosoftTodoDbPath();
    if (!dbPath) {
      return {
        available: false,
        error: 'Database locale di Microsoft To Do non trovato su questo PC.',
        settings: this.settings,
        todayTasks: [],
        upcomingTasks: [],
        allActiveTasks: [],
        formatted: {
          todayText: 'NESSUN IMPEGNO OGGI',
          upcomingText: 'NESSUN IMPEGNO FUTURO',
          shortSummary: 'TODO: 0'
        }
      };
    }

    try {
      const DatabaseSync = loadDatabaseSync();
      if (!DatabaseSync) {
        return {
          available: false,
          error: 'Built-in node:sqlite requires Node.js >= 22.5.0.',
          settings: this.settings,
          todayTasks: [],
          upcomingTasks: [],
          allActiveTasks: [],
          formatted: {
            todayText: 'TODO N/D',
            upcomingText: 'TODO N/D',
            shortSummary: 'TODO N/D'
          }
        };
      }
      const db = new DatabaseSync(dbPath, { readOnly: true });

      const folders = db
        .prepare('SELECT local_id, name FROM task_folders WHERE deleted = 0')
        .all();
      const folderMap = {};
      for (const f of folders) {
        folderMap[f.local_id] = f.name;
      }

      const rawTasks = db
        .prepare(
          `SELECT _id, subject, status, due_date, committed_date, importance, source, task_folder_local_id, created_datetime
           FROM tasks
           WHERE deleted = 0
             AND status != 'Completed'
             AND (source IS NULL OR source NOT IN ('com.microsoft.todo.gettingstarted', 'com.microsoft.todo.groceries'))
           ORDER BY due_date ASC, importance DESC, _id DESC`
        )
        .all();

      db.close();

      // Data locale odierna nel formato YYYY-MM-DD
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const todayIso = `${yyyy}-${mm}-${dd}`;

      const todayTasks = [];
      const upcomingTasks = [];
      const allActiveTasks = [];

      for (const t of rawTasks) {
        const dueDate = t.due_date ? String(t.due_date).slice(0, 10) : null;
        const committedDate = t.committed_date ? String(t.committed_date).slice(0, 10) : null;
        const item = {
          id: t._id,
          title: cleanTextForLaMetric(t.subject),
          dueDate,
          dueDateFormatted: formatShortDateIt(dueDate),
          isMyDay: committedDate === todayIso,
          isDueToday: dueDate === todayIso,
          isOverdue: Boolean(dueDate && dueDate < todayIso),
          isUpcoming: Boolean(dueDate && dueDate > todayIso),
          importance: Boolean(t.importance),
          folderName: folderMap[t.task_folder_local_id] || 'Attività'
        };

        allActiveTasks.push(item);

        if (
          item.isDueToday ||
          item.isMyDay ||
          (this.settings.includeOverdueInToday && item.isOverdue) ||
          (this.settings.includeNoDateInToday && !dueDate)
        ) {
          todayTasks.push(item);
        } else if (item.isUpcoming) {
          upcomingTasks.push(item);
        }
      }

      const todayText =
        todayTasks.length > 0
          ? `OGGI: ${todayTasks.map((t) => t.title).join(' • ')}`
          : 'OGGI: NESSUN IMPEGNO';

      const upcomingText =
        upcomingTasks.length > 0
          ? `PROSSIMI: ${upcomingTasks
              .map((t) => `${t.dueDateFormatted} ${t.title}`)
              .join(' • ')}`
          : 'PROSSIMI GIORNI: NESSUN IMPEGNO';

      return {
        available: true,
        dbPath,
        todayIso,
        settings: this.settings,
        todayTasks,
        upcomingTasks,
        allActiveTasks,
        formatted: {
          todayText,
          upcomingText,
          shortSummary: `TODO OGGI ${todayTasks.length} • FUTURI ${upcomingTasks.length}`,
          firstToday: todayTasks[0]?.title || 'Nessun impegno oggi',
          firstUpcoming: upcomingTasks[0]
            ? `${upcomingTasks[0].dueDateFormatted} ${upcomingTasks[0].title}`
            : 'Nessun impegno futuro'
        },
        updatedAt: new Date().toISOString()
      };
    } catch (err) {
      logger.error('INTEGRAZIONI', 'Errore lettura database Microsoft To Do', { error: err.message });
      return {
        available: false,
        error: err.message,
        settings: this.settings,
        todayTasks: [],
        upcomingTasks: [],
        allActiveTasks: [],
        formatted: {
          todayText: 'TODO N/D',
          upcomingText: 'TODO N/D',
          shortSummary: 'TODO N/D'
        }
      };
    }
  }

  /**
   * Invia sul LaMetric TIME la notifica con gli impegni di OGGI.
   */
  async sendTodayNotification(lametricClient) {
    const summary = this.getTasksSummary();
    const tasks = summary.todayTasks;

    const frames =
      tasks.length > 0
        ? [
            {
              icon: 'i120',
              text: `IMPEGNI OGGI (${tasks.length})`
            },
            ...tasks.slice(0, 5).map((t) => ({
              icon: t.isOverdue ? 'i555' : 'i120',
              text: t.title
            }))
          ]
        : [
            {
              icon: 'i120',
              text: 'OGGI NESSUN IMPEGNO IN MICROSOFT TO DO'
            }
          ];

    const result = await lametricClient.sendNotification({
      priority: 'info',
      icon_type: 'info',
      lifeTime: 90000,
      model: {
        cycles: 2,
        frames,
        sound: {
          category: 'notifications',
          id: 'notification',
          repeat: 1
        }
      }
    });

    logger.info('INTEGRAZIONI', 'Inviato riepilogo Microsoft To Do (Impegni di Oggi) al LaMetric', {
      count: tasks.length
    });
    return { summary, result };
  }

  /**
   * Invia sul LaMetric TIME la notifica con gli impegni dei GIORNI SUCCESSIVI.
   */
  async sendUpcomingNotification(lametricClient) {
    const summary = this.getTasksSummary();
    const tasks = summary.upcomingTasks;

    const frames =
      tasks.length > 0
        ? [
            {
              icon: 'i87',
              text: `PROSSIMI GIORNI (${tasks.length})`
            },
            ...tasks.slice(0, 5).map((t) => ({
              icon: 'i87',
              text: `${t.dueDateFormatted}: ${t.title}`
            }))
          ]
        : [
            {
              icon: 'i87',
              text: 'PROSSIMI GIORNI: NESSUN IMPEGNO PROGRAMMATO'
            }
          ];

    const result = await lametricClient.sendNotification({
      priority: 'info',
      icon_type: 'info',
      lifeTime: 90000,
      model: {
        cycles: 2,
        frames,
        sound: {
          category: 'notifications',
          id: 'notification2',
          repeat: 1
        }
      }
    });

    logger.info('INTEGRAZIONI', 'Inviato riepilogo Microsoft To Do (Giorni Successivi) al LaMetric', {
      count: tasks.length
    });
    return { summary, result };
  }

  /**
   * Avvia lo scheduler automatico che controlla ogni 30 secondi:
   * - Al minuto :00 di ogni ora -> invia gli impegni del giorno;
   * - Alle 10:00 (mattina) e alle 20:00 (sera) -> invia gli impegni dei giorni successivi.
   */
  startScheduler(lametricClient) {
    if (this.schedulerInterval) clearInterval(this.schedulerInterval);

    this.schedulerInterval = setInterval(async () => {
      try {
        const now = new Date();
        const yyyyMmDd = now.toISOString().slice(0, 10);
        const hour = now.getHours();
        const minute = now.getMinutes();

        // 1. Notifica Giorni Successivi alle 10:00 e alle 20:00 (al minuto 0)
        if (
          this.settings.dailyUpcomingEnabled &&
          minute === 0 &&
          (hour === this.settings.morningHour || hour === this.settings.eveningHour)
        ) {
          const upcomingKey = `${yyyyMmDd}-${hour}-upcoming`;
          if (this.lastUpcomingTriggerKey !== upcomingKey) {
            this.lastUpcomingTriggerKey = upcomingKey;
            await this.sendUpcomingNotification(lametricClient);
          }
        }

        // 2. Notifica Impegni di Oggi ogni ora (al minuto 0, tra le 08:00 e le 22:00)
        if (this.settings.hourlyTodayEnabled && minute === 0 && hour >= 8 && hour <= 22) {
          const hourlyKey = `${yyyyMmDd}-${hour}-today`;
          if (this.lastHourlyTriggerKey !== hourlyKey) {
            this.lastHourlyTriggerKey = hourlyKey;
            await this.sendTodayNotification(lametricClient);
          }
        }
      } catch (err) {
        logger.warn('INTEGRAZIONI', 'Errore durante esecuzione scheduler Microsoft To Do', {
          error: err.message
        });
      }
    }, 30000);

    if (this.schedulerInterval.unref) {
      this.schedulerInterval.unref();
    }
  }
}

module.exports = new MicrosoftTodoService();
