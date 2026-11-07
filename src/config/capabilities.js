/**
 * Matrice ufficiale delle capacità e dei limiti del modello LaMetric TIME precedente al 2022.
 * Basata esclusivamente sulla documentazione ufficiale:
 * - LaMetric Local Device API v2: https://lametric-documentation.readthedocs.io/en/latest/reference-guides/device-api.html
 * - LaMetric Notification Model: https://lametric-documentation.readthedocs.io/en/latest/reference-guides/device-notifications.html
 * - My Data DIY JSON Specification: https://help.lametric.com/support/solutions/articles/60000813537-my-data-diy
 */

const CAPABILITY_STATUS = {
  SUPPORTED: {
    code: 'supported',
    label: 'Supportata',
    description: 'Funzione pienamente documentata ed eseguibile tramite API locale v2 sul modello pre-2022.'
  },
  REQUIRES_SETUP: {
    code: 'requires_setup',
    label: 'Richiede configurazione',
    description: 'Funzione supportata ma che richiede un passaggio preliminare nell’app mobile LaMetric o nel portale developer.lametric.com.'
  },
  UNSUPPORTED: {
    code: 'unsupported',
    label: 'Non verificata/non disponibile per questo modello',
    description: 'Funzione assente nell’API locale o esclusiva dei modelli LaMetric TIME prodotti dal 2022 in poi.'
  }
};

const PRE2022_CAPABILITIES = [
  // --- 1. Implementabili direttamente via API Locale v2 ---
  {
    id: 'device_state',
    category: 'Dispositivo',
    title: 'Stato completo del dispositivo e versione firmware',
    endpoint: 'GET /api/v2/device',
    status: CAPABILITY_STATUS.SUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.SUPPORTED.label,
    details: 'Restituisce nome, numero di serie, versione OS, modalità, stato audio, display, Wi-Fi e Bluetooth.'
  },
  {
    id: 'display_control',
    category: 'Dispositivo',
    title: 'Controllo luminosità e modalità display (Auto/Manuale)',
    endpoint: 'GET / PUT /api/v2/device/display',
    status: CAPABILITY_STATUS.SUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.SUPPORTED.label,
    details: 'Consente di leggere le dimensioni (37x8), lo stato screensaver e modificare brightness (0-100) e brightness_mode ("auto" o "manual").'
  },
  {
    id: 'audio_control',
    category: 'Dispositivo',
    title: 'Controllo volume altoparlante',
    endpoint: 'GET / PUT /api/v2/device/audio',
    status: CAPABILITY_STATUS.SUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.SUPPORTED.label,
    details: 'Consente di leggere e impostare il livello del volume tra 0 e 100.'
  },
  {
    id: 'bluetooth_control',
    category: 'Dispositivo',
    title: 'Attivazione/Disattivazione e rinomina Bluetooth',
    endpoint: 'GET / PUT /api/v2/device/bluetooth',
    status: CAPABILITY_STATUS.SUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.SUPPORTED.label,
    details: 'Consente di leggere MAC/stato pairing e modificare active (true/false) o name (nome Bluetooth).'
  },
  {
    id: 'wifi_status',
    category: 'Dispositivo',
    title: 'Lettura stato rete Wi-Fi (SSID, IP, Segnale, MAC)',
    endpoint: 'GET /api/v2/device/wifi',
    status: CAPABILITY_STATUS.SUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.SUPPORTED.label,
    details: 'Sola lettura: mostra SSID (essid), IPv4, potenza segnale, crittografia e indirizzo MAC.'
  },
  {
    id: 'notifications_crud',
    category: 'Notifiche',
    title: 'Invio, lettura coda e cancellazione notifiche locali',
    endpoint: 'POST / GET / DELETE /api/v2/device/notifications',
    status: CAPABILITY_STATUS.SUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.SUPPORTED.label,
    details: 'Supporta frames multipli (text, icon, goalData, chartData), priority (info, warning, critical), icon_type (none, info, alert), cycles (persistenza), lifeTime (ms in coda) e sound.'
  },
  {
    id: 'apps_list_nav',
    category: 'App e Widget',
    title: 'Elenco app installate, cambio app (Succ./Prec.) e attivazione widget',
    endpoint: 'GET /api/v2/device/apps | PUT /api/v2/device/apps/next | prev | activate',
    status: CAPABILITY_STATUS.SUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.SUPPORTED.label,
    details: 'Elenca package, widget ID e azioni supportate; permette di scorrere tra le app o portare in primo piano uno specifico widget.'
  },
  {
    id: 'apps_actions',
    category: 'App e Widget',
    title: 'Controllo azioni app integrate (Radio, Timer, Cronometro, Sveglia, Meteo)',
    endpoint: 'POST /api/v2/device/apps/:package/widgets/:id/actions',
    status: CAPABILITY_STATUS.SUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.SUPPORTED.label,
    details: 'Azioni ufficiali: radio (play, stop, next, prev), countdown (configure, start, pause, reset), stopwatch (start, pause, reset), clock (alarm, clockface), weather (forecast).'
  },

  // --- 2. Richiedono App Mobile LaMetric o Account Developer / Configurazione ---
  {
    id: 'api_key_retrieval',
    category: 'Credenziali e Account',
    title: 'Recupero della Device API Key',
    endpoint: 'https://developer.lametric.com (My Devices)',
    status: CAPABILITY_STATUS.REQUIRES_SETUP.code,
    statusLabel: CAPABILITY_STATUS.REQUIRES_SETUP.label,
    details: 'Sui modelli pre-2022 la chiave API locale non può essere generata da browser locale col tasto fisico, ma si copia dal portale ufficiale developer.lametric.com accedendo col proprio account.'
  },
  {
    id: 'my_data_diy_poll',
    category: 'Dati Personalizzati',
    title: 'Visualizzazione dati personalizzati con My Data DIY (HTTP Poll)',
    endpoint: 'GET http://<IP_PC>:<PORTA>/api/mydata/feed.json',
    status: CAPABILITY_STATUS.REQUIRES_SETUP.code,
    statusLabel: CAPABILITY_STATUS.REQUIRES_SETUP.label,
    details: 'Questa dashboard ospita il feed JSON nel formato ufficiale { "frames": [...] }. Richiede che l’app "My Data DIY" sia installata sul LaMetric e configurata (una sola volta dall’app mobile) per puntare all’URL del PC.'
  },
  {
    id: 'indicator_local_push',
    category: 'Dati Personalizzati',
    title: 'Aggiornamento diretto Indicator App (Local Push v1)',
    endpoint: 'POST https://<IP_LAMETRIC>:4343/api/v1/dev/widget/update/:package/:widget_id',
    status: CAPABILITY_STATUS.REQUIRES_SETUP.code,
    statusLabel: CAPABILITY_STATUS.REQUIRES_SETUP.label,
    details: 'Funziona sui modelli pre-2022 ma richiede la creazione di una propria Indicator App privata sul portale developer.lametric.com per ottenere package, widget_id e X-Access-Token.'
  },
  {
    id: 'integrations_third_party',
    category: 'Integrazioni',
    title: 'Collegamento opzionale a Zapier e Home Assistant',
    endpoint: 'Moduli Webhook / REST API locali',
    status: CAPABILITY_STATUS.REQUIRES_SETUP.code,
    statusLabel: CAPABILITY_STATUS.REQUIRES_SETUP.label,
    details: 'Richiede configurazione esplicita e abilitazione manuale dall’utente. Nessun dato viene trasmesso finché il modulo resta disabilitato.'
  },

  // --- 3. Non supportate o non disponibili sul modello pre-2022 ---
  {
    id: 'native_web_portal',
    category: 'Limiti Hardware Pre-2022',
    title: 'Interfaccia Web integrata a bordo del LaMetric (Web Configurator)',
    endpoint: 'Non presente sul firmware/hardware pre-2022',
    status: CAPABILITY_STATUS.UNSUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.UNSUPPORTED.label,
    details: 'Solo i modelli LaMetric TIME prodotti dal 2022 in poi dispongono di una pagina web di configurazione integrata direttamente sull’IP dell’orologio. Questa dashboard sul PC nasce proprio per sopperire a tale assenza usando l’API REST v2.'
  },
  {
    id: 'wifi_change_web',
    category: 'Limiti Hardware Pre-2022',
    title: 'Modifica rete/password Wi-Fi del dispositivo via Web',
    endpoint: 'PUT /api/v2/device/wifi (Non esiste nell’API ufficiale)',
    status: CAPABILITY_STATUS.UNSUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.UNSUPPORTED.label,
    details: 'L’endpoint /api/v2/device/wifi supporta esclusivamente il metodo GET. Per cambiare rete Wi-Fi su un modello pre-2022 è indispensabile usare l’app mobile LaMetric Time su smartphone.'
  },
  {
    id: 'app_install_uninstall_web',
    category: 'Limiti Hardware Pre-2022',
    title: 'Installazione, disinstallazione o riordino app dal Market via API locale',
    endpoint: 'Non disponibile nell’API v2',
    status: CAPABILITY_STATUS.UNSUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.UNSUPPORTED.label,
    details: 'L’API locale permette di elencare, attivare e controllare le app già installate, ma l’installazione di nuove app dal LaMetric Market o l’aggiunta di URL stazioni radio richiede l’app mobile.'
  },
  {
    id: 'live_framebuffer_capture',
    category: 'Limiti Hardware Pre-2022',
    title: 'Lettura pixel in tempo reale (Live Screen Mirroring) dal dispositivo',
    endpoint: 'Non disponibile nell’API v2',
    status: CAPABILITY_STATUS.UNSUPPORTED.code,
    statusLabel: CAPABILITY_STATUS.UNSUPPORTED.label,
    details: 'Il firmware non espone un endpoint per catturare i pixel correnti dello schermo 37x8. La dashboard offre però un simulatore LED 37x8 locale per l’anteprima fedele delle notifiche e dei frame My Data DIY prima dell’invio.'
  }
];

/**
 * Suoni ufficiali documentati per POST /api/v2/device/notifications
 * Fonte: https://lametric-documentation.readthedocs.io/en/latest/reference-guides/device-notifications.html
 */
const OFFICIAL_SOUNDS = {
  notifications: [
    'bicycle',
    'car',
    'cash',
    'cat',
    'dog',
    'dog2',
    'energy',
    'knock-knock',
    'letter_email',
    'lose1',
    'lose2',
    'negative1',
    'negative2',
    'negative3',
    'negative4',
    'negative5',
    'notification',
    'notification2',
    'notification3',
    'notification4',
    'open_door',
    'positive1',
    'positive2',
    'positive3',
    'positive4',
    'positive5',
    'positive6',
    'statistic',
    'thunder',
    'water1',
    'water2',
    'win',
    'win2',
    'wind',
    'wind_short'
  ],
  alarms: [
    'alarm1',
    'alarm2',
    'alarm3',
    'alarm4',
    'alarm5',
    'alarm6',
    'alarm7',
    'alarm8',
    'alarm9',
    'alarm10',
    'alarm11',
    'alarm12',
    'alarm13'
  ]
};

/**
 * Azioni ufficiali documentate per le app preinstallate (/api/v2/device/apps/:package/widgets/:id/actions)
 * Fonte: https://lametric-documentation.readthedocs.io/en/latest/reference-guides/device-apps.html
 */
const DOCUMENTED_APP_ACTIONS = {
  'com.lametric.radio': {
    title: 'Radio Internet',
    description: 'Controllo riproduzione stazioni radio configurate sul dispositivo.',
    actions: [
      { id: 'radio.play', label: 'Avvia Radio (Play)', destructive: false, params: {} },
      { id: 'radio.stop', label: 'Ferma Radio (Stop)', destructive: true, confirmMessage: 'Vuoi interrompere la riproduzione della radio sul LaMetric?' },
      { id: 'radio.next', label: 'Stazione Successiva', destructive: true, confirmMessage: 'Vuoi passare alla stazione radio successiva?' },
      { id: 'radio.prev', label: 'Stazione Precedente', destructive: true, confirmMessage: 'Vuoi tornare alla stazione radio precedente?' }
    ]
  },
  'com.lametric.countdown': {
    title: 'Timer (Conto alla rovescia)',
    description: 'Configurazione durata (in secondi) e controllo del timer.',
    actions: [
      {
        id: 'countdown.configure',
        label: 'Configura Durata Timer',
        destructive: true,
        confirmMessage: 'Vuoi modificare la durata del timer? Eventuali conteggi in corso verranno reimpostati.',
        paramsSchema: {
          duration: { type: 'number', min: 1, max: 86400, default: 300, label: 'Durata (secondi)' },
          start_now: { type: 'boolean', default: true, label: 'Avvia subito dopo la configurazione' }
        }
      },
      { id: 'countdown.start', label: 'Avvia Timer', destructive: false, params: {} },
      { id: 'countdown.pause', label: 'Pausa Timer', destructive: true, confirmMessage: 'Vuoi mettere in pausa il timer in esecuzione?' },
      { id: 'countdown.reset', label: 'Reset Timer', destructive: true, confirmMessage: 'Vuoi azzerare il timer?' }
    ]
  },
  'com.lametric.stopwatch': {
    title: 'Cronometro',
    description: 'Controllo avvio, pausa e azzeramento del cronometro.',
    actions: [
      { id: 'stopwatch.start', label: 'Avvia Cronometro', destructive: false, params: {} },
      { id: 'stopwatch.pause', label: 'Pausa Cronometro', destructive: true, confirmMessage: 'Vuoi mettere in pausa il cronometro?' },
      { id: 'stopwatch.reset', label: 'Azzera Cronometro', destructive: true, confirmMessage: 'Vuoi azzerare il cronometro?' }
    ]
  },
  'com.lametric.clock': {
    title: 'Orologio e Sveglia',
    description: 'Configurazione sveglia e stile del quadrante.',
    actions: [
      {
        id: 'clock.alarm',
        label: 'Configura Sveglia',
        destructive: true,
        confirmMessage: 'Vuoi modificare le impostazioni della sveglia sul LaMetric?',
        paramsSchema: {
          enabled: { type: 'boolean', default: true, label: 'Sveglia attiva' },
          time: { type: 'string', default: '07:30:00', label: 'Orario (HH:MM:SS)' },
          wake_with_radio: { type: 'boolean', default: false, label: 'Sveglia con la radio' }
        }
      },
      {
        id: 'clock.clockface',
        label: 'Cambia Quadrante (Clockface)',
        destructive: true,
        confirmMessage: 'Vuoi cambiare lo stile del quadrante dell’orologio?',
        paramsSchema: {
          type: {
            type: 'select',
            options: [
              { value: 'none', label: 'Solo orario (Nessuna icona automatica)' },
              { value: 'weather', label: 'Icona Meteo corrente' },
              { value: 'page_a_day', label: 'Calendario (Giorno del mese)' }
            ],
            default: 'weather',
            label: 'Tipo quadrante'
          },
          icon: { type: 'string', default: '', label: 'Icona personalizzata opzionale (es. i2867 o data:image/png;base64,...)' }
        }
      }
    ]
  },
  'com.lametric.weather': {
    title: 'Meteo',
    description: 'Visualizzazione previsioni meteo della località configurata.',
    actions: [
      { id: 'weather.forecast', label: 'Mostra Previsioni Meteo', destructive: false, params: {} }
    ]
  }
};

/**
 * Raccolta di icone LaMetric comuni con ID ufficiale e matrice 8x8 di riferimento
 * per l'anteprima locale nel simulatore LED 37x8.
 */
const PRESET_ICONS = [
  { id: 'i2867', name: 'Saluto / Messaggio', category: 'Comuni', color: '#ffb300' },
  { id: 'i555', name: 'Informazione (i)', category: 'Stato', color: '#29b6f6' },
  { id: 'i120', name: 'Avviso / Esclamativo', category: 'Stato', color: '#ffa726' },
  { id: 'i3421', name: 'Spunta Verde (OK)', category: 'Stato', color: '#66bb6a' },
  { id: 'a2867', name: 'Campanella Animata', category: 'Notifiche', color: '#ffca28' },
  { id: 'i794', name: 'Termometro / Temperatura', category: 'Sensori', color: '#ef5350' },
  { id: 'i2056', name: 'Goccia / Umidità', category: 'Sensori', color: '#42a5f5' },
  { id: 'i3389', name: 'Fulmine / Energia', category: 'Sensori', color: '#ffee58' },
  { id: 'i34', name: 'Moneta / Pagamento', category: 'Business', color: '#66bb6a' },
  { id: 'i43', name: 'Email / Busta', category: 'Comunicazione', color: '#ab47bc' },
  { id: 'i1996', name: 'Cuore', category: 'Comuni', color: '#ec407a' },
  { id: 'i87', name: 'Orologio / Timer', category: 'Utilità', color: '#26c6da' }
];

module.exports = {
  CAPABILITY_STATUS,
  PRE2022_CAPABILITIES,
  OFFICIAL_SOUNDS,
  DOCUMENTED_APP_ACTIONS,
  PRESET_ICONS
};
