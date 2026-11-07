/**
 * Modulo separato per l'integrazione opzionale con Home Assistant.
 * Metodi ufficiali e documentati supportati per LaMetric TIME pre-2022:
 * 1. Integrazione nativa "LaMetric" di Home Assistant (usa direttamente la Local API v2 del dispositivo).
 * 2. Lettura di un'entità Home Assistant via REST API ufficiale (GET /api/states/<entity_id>)
 *    per visualizzarne il valore in My Data DIY ({{ha_state}}) o inviarlo come notifica locale.
 * 3. Trigger di un Webhook locale Home Assistant (POST /api/webhook/<webhook_id>).
 *
 * GARANZIA DI PRIVACY:
 * - Nessuna richiesta viene effettuata verso Home Assistant finché l'utente non abilita il modulo.
 */

const http = require('http');
const https = require('https');
const { URL } = require('url');
const storage = require('../config/storage');
const logger = require('../services/logger');
const { myDataDiyService } = require('../services/myDataDiyService');
const { lametricClient } = require('../services/lametricClient');

class HomeAssistantIntegrationModule {
  getDataDisclosure() {
    return {
      moduleName: 'Home Assistant (Integrazione Ufficiale LaMetric & REST API Locale)',
      defaultState: 'Disabilitato (nessuna comunicazione automatica)',
      officialMethods: [
        {
          name: 'Metodo 1: Integrazione Ufficiale "LaMetric" in Home Assistant',
          status: 'supported',
          description:
            'Home Assistant include dal 2017 l’integrazione ufficiale "LaMetric" compatibile con tutti i modelli pre-2022 tramite API locale (IP + Device API Key).'
        },
        {
          name: 'Metodo 2: Lettura Sensore Home Assistant -> My Data DIY / Notifica',
          status: 'requires_setup',
          description:
            'Interroga GET /api/states/<entity_id> sulla tua istanza locale di Home Assistant per aggiornare il segnaposto {{ha_state}} in My Data DIY o inviare una notifica al LaMetric.'
        }
      ],
      outboundDataSent: {
        destination: 'Esclusivamente l’URL dell’istanza Home Assistant configurata dall’utente (es. http://192.168.1.100:8123)',
        headers: {
          Authorization: 'Bearer <HA_ACCESS_TOKEN> (solo verso il tuo server Home Assistant)',
          'Content-Type': 'application/json'
        },
        endpointsCalled: [
          'GET /api/states/<entity_id> (nessun corpo inviato, sola lettura stato entità)',
          'POST /api/webhook/<webhook_id> (solo se azionato manualmente dall’utente)'
        ],
        neverSent: ['LAMETRIC_API_KEY', 'Token Zapier', 'Credenziali di altri servizi']
      }
    };
  }

  /**
   * Legge lo stato di un'entità da Home Assistant (GET /api/states/<entity_id>)
   * e aggiorna la variabile {{ha_state}} per My Data DIY, opzionalmente inviando anche una notifica.
   */
  async syncEntityState({ notifyDevice = false } = {}) {
    const creds = storage.getInternalCredentials();
    const haCfg = creds.integrations.homeAssistant;

    if (!haCfg.enabled) {
      const err = new Error(
        'L’integrazione Home Assistant è disabilitata. Abilitala esplicitamente nella sezione Integrazioni.'
      );
      err.statusCode = 403;
      throw err;
    }

    if (!haCfg.entityId || !haCfg.entityId.trim()) {
      throw new Error('ID entità Home Assistant mancante (es. sensor.temperatura_casa).');
    }

    if (creds.demoMode) {
      const simulatedValue = '21.8 °C';
      myDataDiyService.setExternalVariable('ha_state', simulatedValue);
      logger.info('INTEGRAZIONI', `[DEMO] Simulazione lettura entità Home Assistant ${haCfg.entityId}`, {
        simulatedValue
      });
      if (notifyDevice) {
        await lametricClient.sendNotification({
          priority: 'info',
          icon_type: 'info',
          model: {
            cycles: 1,
            frames: [{ icon: 'i794', text: `${haCfg.entityId}: ${simulatedValue}` }]
          }
        });
      }
      return {
        demoMode: true,
        entityId: haCfg.entityId,
        formattedState: simulatedValue,
        message: 'Modalità Demo attiva: valore simulato aggiornato in {{ha_state}}.'
      };
    }

    if (!haCfg.baseUrl || !haCfg.accessToken) {
      throw new Error('Configura URL base e Long-Lived Access Token di Home Assistant.');
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(`/api/states/${encodeURIComponent(haCfg.entityId.trim())}`, haCfg.baseUrl);
    } catch {
      throw new Error('URL base di Home Assistant non valido.');
    }

    const transport = parsedUrl.protocol === 'https:' ? https : http;

    const entityData = await new Promise((resolve, reject) => {
      const req = transport.request(
        {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 8123),
          path: parsedUrl.pathname,
          method: 'GET',
          headers: {
            Authorization: `Bearer ${haCfg.accessToken.trim()}`,
            Accept: 'application/json'
          },
          timeout: 5000
        },
        (res) => {
          let raw = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            raw += chunk;
          });
          res.on('end', () => {
            if (res.statusCode < 200 || res.statusCode >= 300) {
              return reject(new Error(`Home Assistant ha risposto con HTTP ${res.statusCode}.`));
            }
            try {
              resolve(JSON.parse(raw));
            } catch {
              reject(new Error('Risposta non JSON da Home Assistant.'));
            }
          });
        }
      );

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Timeout di connessione verso Home Assistant.'));
      });
      req.on('error', (err) => reject(new Error(`Errore di connessione a Home Assistant: ${err.message}`)));
      req.end();
    });

    const unit = entityData?.attributes?.unit_of_measurement || '';
    const friendlyName = entityData?.attributes?.friendly_name || haCfg.entityId;
    const formattedState = `${entityData.state}${unit ? ' ' + unit : ''}`.trim();

    myDataDiyService.setExternalVariable('ha_state', formattedState);
    logger.info('INTEGRAZIONI', `Stato entità Home Assistant ${haCfg.entityId} sincronizzato`, {
      state: formattedState
    });

    if (notifyDevice) {
      await lametricClient.sendNotification({
        priority: 'info',
        icon_type: 'info',
        model: {
          cycles: 1,
          frames: [{ icon: 'i794', text: `${friendlyName}: ${formattedState}` }]
        }
      });
    }

    return {
      demoMode: false,
      entityId: haCfg.entityId,
      friendlyName,
      formattedState
    };
  }
}

module.exports = new HomeAssistantIntegrationModule();
