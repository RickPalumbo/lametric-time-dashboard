# Dashboard Web Locale per LaMetric TIME (Modelli precedenti al 2022)

Web app locale in italiano progettata per controllare, monitorare e personalizzare un **LaMetric TIME prodotto prima del 2022** direttamente dal proprio PC Windows sulla rete locale (LAN), utilizzando esclusivamente le specifiche ufficiali documentate da LaMetric (**Local Device API v2**, **My Data DIY JSON Specification** e **Local Push v1**).

---

## Perché i modelli precedenti al 2022 necessitano di questa Dashboard sul PC?

I modelli LaMetric TIME prodotti **dal 2022 in poi** integrano a bordo dell'orologio un portale web di configurazione (*Web Configurator*).
I modelli **precedenti al 2022 (es. revisione hardware LM 37X8 classica)** **non dispongono di alcuna interfaccia web integrata**: aprendo l'indirizzo IP del dispositivo in un browser viene restituito solo un errore JSON `Authorization is required`. Tuttavia, il firmware dei modelli pre-2022 espone sulla rete locale la **REST API v2** (porte `8080` HTTP e `4343` HTTPS) e supporta l'app ufficiale **My Data DIY**.

Questa web app gira localmente sul tuo PC e fornisce:
1. Un'interfaccia web completa in italiano che dialoga con l'API locale v2 del tuo LaMetric TIME pre-2022.
2. Un server JSON locale integrato (`GET /api/mydata/feed.json`) per alimentare **My Data DIY** senza scrivere codice.
3. Un **Simulatore della matrice LED 37×8** e una **Modalità Demo** chiaramente etichettata che permette di provare ogni funzione senza inviare comandi reali.

---

## 1. Funzioni supportate, funzioni che richiedono configurazione e limiti del modello pre-2022

Prima dell'implementazione sono state verificate tutte le specifiche nella documentazione ufficiale (`lametric-documentation.readthedocs.io` e `help.lametric.com`).

### A. Funzioni implementabili e controllabili direttamente via API Locale v2 (`Supportata`)
| Funzione | Endpoint Ufficiale | Dettagli |
| :--- | :--- | :--- |
| **Verifica connessione e stato completo** | `GET /api/v2/device` | Legge nome, seriale, modello (`LM 37X8`), versione OS/firmware, modalità e sottosistemi. |
| **Controllo Display e Luminosità** | `GET / PUT /api/v2/device/display` | Legge dimensioni (`37x8`), stato screensaver e imposta `brightness` (`0..100`) e `brightness_mode` (`auto` o `manual`). |
| **Controllo Audio e Volume** | `GET / PUT /api/v2/device/audio` | Legge i limiti audio e imposta `volume` (`0..100`). |
| **Controllo Bluetooth** | `GET / PUT /api/v2/device/bluetooth` | Legge indirizzo MAC e stato pairing; attiva/disattiva Bluetooth (`active`) e modifica il nome visibile (`name`). |
| **Stato Rete Wi-Fi (Sola lettura)** | `GET /api/v2/device/wifi` | Legge SSID (`essid`), indirizzo IP, netmask, indirizzo MAC, crittografia e intensità segnale (`strength`). |
| **Invio Notifiche e Coda** | `POST / GET / DELETE /api/v2/device/notifications` | Invia notifiche con `priority` (`info`, `warning`, `critical`), `icon_type` (`none`, `info`, `alert`), `lifeTime` (permanenza in coda in ms), `model.cycles` (cicli di scorrimento, `0` = fissa sullo schermo), `model.frames` (`text`, `icon`, `goalData`, `chartData`) e `model.sound` (`notifications` / `alarms`). |
| **Elenco e Navigazione App/Widget** | `GET /api/v2/device/apps`<br>`PUT /api/v2/device/apps/next \| prev`<br>`PUT /api/v2/device/apps/:pkg/widgets/:id/activate` | Elenca tutte le app installate con i relativi `widgets` e `actions`, passa all'app precedente/successiva o porta in primo piano un widget specifico. |
| **Azioni App: Radio** | `POST /api/v2/device/apps/com.lametric.radio/widgets/:id/actions` | Azioni documentate: `radio.play`, `radio.stop`, `radio.next`, `radio.prev`. |
| **Azioni App: Timer (Countdown)** | `POST /api/v2/device/apps/com.lametric.countdown/widgets/:id/actions` | Azioni documentate: `countdown.configure` (`duration` in secondi, `start_now`), `countdown.start`, `countdown.pause`, `countdown.reset`. |
| **Azioni App: Cronometro** | `POST /api/v2/device/apps/com.lametric.stopwatch/widgets/:id/actions` | Azioni documentate: `stopwatch.start`, `stopwatch.pause`, `stopwatch.reset`. |
| **Azioni App: Orologio / Sveglia** | `POST /api/v2/device/apps/com.lametric.clock/widgets/:id/actions` | Azioni documentate: `clock.alarm` (`enabled`, `time`, `wake_with_radio`), `clock.clockface` (`type`: `none`, `weather`, `page_a_day`, `icon`). |
| **Azioni App: Meteo** | `POST /api/v2/device/apps/com.lametric.weather/widgets/:id/actions` | Azione documentata: `weather.forecast`. |

### B. Funzioni che richiedono l'app mobile LaMetric o l'account su `developer.lametric.com` (`Richiede configurazione`)
- **Recupero della Device API Key**: sui modelli pre-2022 la chiave per l'autenticazione HTTP Basic (`dev:<API_KEY>`) si recupera accedendo con il proprio account a [https://developer.lametric.com](https://developer.lametric.com) nella sezione **My Devices**.
- **Dati personalizzati con My Data DIY (HTTP Poll)**: richiede di installare una tantum l'app gratuita **My Data DIY** sullo smartphone e inserire nelle sue impostazioni l'URL LAN generato da questa dashboard (`http://<IP_DEL_TUO_PC>:3000/api/mydata/feed.json`). Dopo questo passaggio, il contenuto dei frame (`text`, `icon`, `duration` in ms) si governa interamente dal PC.
- **Indicator App privata in modalità Local Push (`POST /api/v1/dev/widget/update/:pkg/:id`)**: opzionale, per chi ha registrato una propria app indicatore su `developer.lametric.com` e possiede il relativo `X-Access-Token`.
- **Integrazioni opzionali (Zapier e Home Assistant)**: progettate come moduli separati e **disabilitate di default**. Richiedono configurazione e abilitazione esplicita da parte dell'utente.

### C. Funzioni NON supportate o non disponibili via Web sui modelli pre-2022 (`Non disponibile per questo modello`)
- **Web Configurator nativo a bordo del dispositivo**: presente solo sui modelli LaMetric TIME prodotti dal 2022 in poi.
- **Cambio rete o password Wi-Fi via Web (`PUT /api/v2/device/wifi`)**: non esiste nell'API v2; per cambiare rete Wi-Fi su un modello pre-2022 è obbligatorio usare l'app mobile LaMetric Time su iOS/Android.
- **Installazione o disinstallazione di app dal LaMetric Market via API locale**: non esistono endpoint `POST` o `DELETE` su `/api/v2/device/apps`. L'aggiunta/rimozione di app o la modifica delle URL delle stazioni radio preferite si effettua dall'app mobile.
- **Cattura in tempo reale dei pixel dello schermo (Live Framebuffer)**: il firmware non espone uno streaming dei pixel accesi sulla matrice 37×8; la dashboard offre un simulatore LED 37×8 locale per l'anteprima prima dell'invio.

---

## 2. Prerequisiti e Avvio su Windows

### Prerequisiti
- **Windows 10 o Windows 11** connesso alla stessa rete locale (Wi-Fi / Ethernet) del LaMetric TIME.
- **Node.js** versione 18 o superiore installato (verificabile con `node --version` in PowerShell; il progetto non richiede alcuna dipendenza esterna da scaricare).

### Avvio Rapido su Windows
1. **Con doppio clic:** fai doppio clic sul file [`avvia-dashboard.bat`](file:///c:/Users/Uni/OneDrive%20-%20Politecnico%20di%20Milano/Desktop/02%20-%20Progetti/sistemazione%20lametric%20tim/avvia-dashboard.bat) presente nella cartella del progetto.
2. **Oppure da terminale PowerShell:**
   ```powershell
   npm start
   ```
3. Apri il browser all'indirizzo:
   ```text
   http://localhost:3000
   ```
4. Per eseguire la suite di test automatici:
   ```powershell
   npm test
   ```

---

## 3. Come trovare l'IP del LaMetric e configurare le credenziali

### Trovare l'indirizzo IP del tuo LaMetric TIME
1. Apri l'app **LaMetric Time** sullo smartphone collegato alla stessa rete Wi-Fi.
2. Tocca il tuo dispositivo → **Impostazioni (icona ingranaggio)** → **Wi-Fi**.
3. Annota il valore riportato alla voce **Indirizzo IP** (es. `192.168.1.50`).
   *(Suggerimento: nel pannello del tuo router domestico, assegna un IP statico in DHCP al MAC address del LaMetric così non cambierà nel tempo).*

### Recuperare la Device API Key
1. Dal browser del PC vai su **[https://developer.lametric.com](https://developer.lametric.com)** ed effettua il login con il tuo account LaMetric.
2. Clicca sul tuo profilo in alto a destra → **My Devices**.
3. Copia la lunga chiave alfanumerica indicata sotto **API Key** accanto al tuo dispositivo.

### Configurare la Dashboard (senza salvare segreti in chiaro nel codice)
Hai due modi sicuri per fornire l'API Key:
- **Dall'interfaccia web (Sezione *Dispositivo*)**: inserisci l'IP e incolla l'API Key. La chiave viene cifrata con **AES-256-GCM** in `data/secrets.enc.json` (file escluso da Git tramite `.gitignore`) oppure tenuta solo in memoria RAM se deselezioni il salvataggio su disco.
- **Tramite file `.env`**: copia [`.env.example`](file:///c:/Users/Uni/OneDrive%20-%20Politecnico%20di%20Milano/Desktop/02%20-%20Progetti/sistemazione%20lametric%20tim/.env.example) in `.env` e compila `LAMETRIC_IP` e `LAMETRIC_API_KEY`.

---

## 4. Configurazione di My Data DIY e Collegamento a Zapier / Home Assistant

### My Data DIY (HTTP Poll)
1. Nella sezione **Dati personalizzati** della dashboard, copia l'URL LAN mostrato in alto (es. `http://192.168.1.20:3000/api/mydata/feed.json`).
2. Sull'app mobile LaMetric Time, apri l'app **My Data DIY** → scegli **HTTP Poll** → incolla l'URL nel campo **URL to get data from**.
3. Se Windows Firewall mostra un avviso al primo avvio di Node.js, consenti l'accesso per le **Reti private** affinché il LaMetric possa raggiungere la porta `3000` del PC.

### Integrazione con Zapier (`src/integrations/zapier.js`)
- Il modulo Zapier è **disabilitato per impostazione predefinita** e non invia alcun dato finché non lo abiliti nella sezione **Integrazioni**.
- **In uscita (da Dashboard a Zapier)**: inserisci un URL *Catch Hook* di *Webhooks by Zapier* (`https://hooks.zapier.com/hooks/catch/...`). Il payload inviato contiene solo `{ event, timestamp, source, demoMode, data: { message, icon } }`. La `LAMETRIC_API_KEY` non viene mai inviata.
- **In ingresso (da Zapier a Dashboard)**: se usi Zapier in rete locale o tramite un tunnel sicuro da te gestito, puoi inviare una richiesta `POST` a `/api/integrations/zapier/incoming` con header `X-Zapier-Token: <tuo_token>` e corpo JSON:
  ```json
  {
    "action": "notify",
    "text": "Nuovo ordine ricevuto!",
    "icon": "i34",
    "priority": "info",
    "cycles": 2
  }
  ```

### Integrazione con Home Assistant (`src/integrations/homeAssistant.js`)
- **Metodo 1 (Integrazione ufficiale nativa Home Assistant)**: in Home Assistant vai su *Impostazioni → Dispositivi e servizi → Aggiungi integrazione → LaMetric* e inserisci IP e API Key del tuo modello pre-2022.
- **Metodo 2 (Lettura sensore in My Data DIY)**: abilitando il modulo nella sezione **Integrazioni** e inserendo l'URL locale di Home Assistant (es. `http://192.168.1.100:8123`), un *Long-Lived Access Token* e un `entity_id` (es. `sensor.temperatura_salotto`), puoi sincronizzare il valore del sensore dentro il segnaposto `{{ha_state}}` di *My Data DIY* o inviarlo come notifica al LaMetric.
