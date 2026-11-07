/**
 * Modulo separato per l'integrazione opzionale con Zapier.
 * Supporta:
 * 1. Integrazione ufficiale Cloud "LaMetric" su Zapier (documentata, non richiede codice esterno ma account LaMetric).
 * 2. Webhook in ingresso ("Webhooks by Zapier" -> POST verso questa dashboard) per inviare notifiche o aggiornare My Data DIY.
 * 3. Catch Hook in uscita (POST da questa dashboard verso https://hooks.zapier.com/hooks/catch/...) SOLO se esplicitamente
 *    configurato e abilitato dall'utente.
 *
 * GARANZIA DI PRIVACY:
 * - Nessun dato viene inviato a Zapier finché l'utente non imposta "enabled: true" e configura l'URL del Webhook.
 * - La Device API Key del LaMetric non viene MAI inclusa nei payload inviati a Zapier.
 */

const https = require('https');
const { URL } = require('url');
const storage = require('../config/storage');
const logger = require('../services/logger');
const { lametricClient } = require('../services/lametricClient');
const { myDataDiyService } = require('../services/myDataDiyService');

class ZapierIntegrationModule {
  /**
   * Restituisce l'informativa trasparente sui dati inviati e ricevuti dal modulo Zapier.
   */
  getDataDisclosure() {
    return {
      moduleName: 'Zapier (Webhooks by Zapier & App Ufficiale LaMetric)',
      defaultState: 'Disabilitato (nessun traffico verso l’esterno)',
      officialMethods: [
        {
          name: 'Metodo 1: App ufficiale LaMetric su Zapier (Cloud)',
          status: 'requires_setup',
          description:
            'Usa l’integrazione ufficiale "LaMetric" presente nel catalogo Zapier associata a una Indicator App creata su developer.lametric.com.'
        },
        {
          name: 'Metodo 2: Webhook verso/da questa Dashboard Locale (Webhooks by Zapier)',
          status: 'requires_setup',
          description:
            'Invia eventi a un "Catch Hook" di Zapier o riceve chiamate POST da Zapier per mostrare notifiche/dati sul LaMetric.'
        }
      ],
      outboundDataSent: {
        destination: 'Esclusivamente l’URL Catch Hook https://hooks.zapier.com/... configurato dall’utente',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'LaMetric-Pre2022-Local-Dashboard/1.0'
        },
        payloadExample: {
          event: 'manual_trigger',
          timestamp: '2026-11-06T23:59:00.000Z',
          source: 'lametric-pre2022-local-dashboard',
          demoMode: false,
          data: {
            message: 'Test evento da Dashboard LaMetric',
            icon: 'i2867'
          }
        },
        neverSent: ['LAMETRIC_API_KEY', 'Credenziali Wi-Fi', 'Token di altre integrazioni', 'Numero di serie del dispositivo']
      },
      inboundDataAccepted: {
        endpoint: 'POST /api/integrations/zapier/incoming',
        authenticationHeader: 'X-Zapier-Token: <token_segreto_configurato_dall_utente>',
        payloadExample: {
          action: 'notify',
          text: 'Nuova email importante!',
          icon: 'i43',
          priority: 'info',
          cycles: 2
        }
      }
    };
  }

  /**
   * Invia un payload JSON al Catch Hook di Zapier SOLO se l'integrazione è abilitata e configurata.
   */
  async sendOutboundWebhook(eventType = 'manual_trigger', customData = {}) {
    const creds = storage.getInternalCredentials();
    const zapierCfg = creds.integrations.zapier;

    if (!zapierCfg.enabled) {
      const err = new Error(
        'L’integrazione Zapier è disabilitata. Abilitala esplicitamente nella sezione Integrazioni prima di inviare dati.'
      );
      err.statusCode = 403;
      throw err;
    }

    if (!zapierCfg.webhookUrl || !zapierCfg.webhookUrl.trim()) {
      const err = new Error('URL Catch Hook di Zapier non configurato.');
      err.statusCode = 400;
      throw err;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(zapierCfg.webhookUrl.trim());
    } catch {
      throw new Error('URL Webhook Zapier non valido.');
    }

    if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname.endsWith('zapier.com')) {
      throw new Error(
        'Per sicurezza, sono accettati solo URL HTTPS ufficiali di Zapier (es. https://hooks.zapier.com/hooks/catch/...).'
      );
    }

    const payload = {
      event: String(eventType || 'manual_trigger'),
      timestamp: new Date().toISOString(),
      source: 'lametric-pre2022-local-dashboard',
      demoMode: Boolean(creds.demoMode),
      data: {
        message: String(customData.message || 'Notifica da Dashboard LaMetric').slice(0, 200),
        icon: String(customData.icon || 'i2867').slice(0, 32)
      }
    };

    if (creds.demoMode) {
      logger.info(
        'INTEGRAZIONI',
        '[DEMO] Simulazione invio Webhook a Zapier (nessuna richiesta esterna inviata in Modalità Demo)',
        { payload }
      );
      return {
        demoMode: true,
        sent: false,
        simulatedPayload: payload,
        message: 'Modalità Demo attiva: nessun dato è stato inviato su Internet a Zapier.'
      };
    }

    const bodyString = JSON.stringify(payload);

    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port || 443,
          path: parsedUrl.pathname + parsedUrl.search,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(bodyString, 'utf8'),
            'User-Agent': 'LaMetric-Pre2022-Local-Dashboard/1.0'
          },
          timeout: 6000
        },
        (res) => {
          let raw = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            raw += chunk;
          });
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              logger.info('INTEGRAZIONI', 'Webhook inviato con successo a Zapier', {
                event: payload.event,
                statusCode: res.statusCode
              });
              resolve({
                demoMode: false,
                sent: true,
                statusCode: res.statusCode,
                sentPayload: payload,
                response: raw.slice(0, 300)
              });
            } else {
              const err = new Error(`Zapier ha restituito lo stato HTTP ${res.statusCode}.`);
              err.statusCode = 502;
              reject(err);
            }
          });
        }
      );

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Timeout durante la connessione al Webhook di Zapier.'));
      });

      req.on('error', (err) => {
        reject(new Error(`Errore di rete verso Zapier: ${err.message}`));
      });

      req.write(bodyString);
      req.end();
    });
  }

  /**
   * Gestisce un webhook in arrivo da Zapier (POST /api/integrations/zapier/incoming)
   */
  async handleIncomingWebhook(headers = {}, body = {}) {
    const creds = storage.getInternalCredentials();
    const zapierCfg = creds.integrations.zapier;

    if (!zapierCfg.enabled) {
      const err = new Error('Il modulo Zapier non è abilitato su questa dashboard.');
      err.statusCode = 403;
      throw err;
    }

    if (zapierCfg.incomingToken && zapierCfg.incomingToken.trim()) {
      const provided = headers['x-zapier-token'] || body.token || '';
      if (provided !== zapierCfg.incomingToken.trim()) {
        logger.warn('SICUREZZA', 'Tentativo di chiamata al webhook Zapier con token non valido');
        const err = new Error('Token X-Zapier-Token mancante o non valido.');
        err.statusCode = 401;
        throw err;
      }
    }

    const action = body.action || 'notify';
    const text = String(body.text || 'Evento da Zapier').slice(0, 180);
    const icon = String(body.icon || 'i2867').slice(0, 32);

    if (action === 'update_mydata') {
      myDataDiyService.setExternalVariable('custom_val', text);
      logger.info('INTEGRAZIONI', 'Valore My Data DIY aggiornato tramite webhook Zapier in ingresso', { text });
      return {
        ok: true,
        action: 'update_mydata',
        updatedValue: text
      };
    }

    const result = await lametricClient.sendNotification({
      priority: body.priority || 'info',
      icon_type: body.icon_type || 'info',
      lifeTime: Number(body.lifeTime) || 120000,
      model: {
        cycles: Number(body.cycles ?? 1),
        frames: [{ icon, text }]
      }
    });

    logger.info('INTEGRAZIONI', 'Notifica inoltrata al LaMetric da webhook Zapier in ingresso', {
      text,
      icon
    });

    return {
      ok: true,
      action: 'notify',
      result
    };
  }
}

module.exports = new ZapierIntegrationModule();
