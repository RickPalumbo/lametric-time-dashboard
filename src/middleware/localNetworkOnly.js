const net = require('net');
const logger = require('../services/logger');

function normalizeIp(rawIp = '') {
  if (!rawIp) return '';
  if (rawIp.startsWith('::ffff:')) {
    return rawIp.slice(7);
  }
  return rawIp;
}

function isLoopbackIp(ip) {
  const norm = normalizeIp(ip);
  return norm === '127.0.0.1' || norm === '::1' || norm.startsWith('127.');
}

function isPrivateLanIp(ip) {
  const norm = normalizeIp(ip);
  if (isLoopbackIp(norm)) return true;

  if (net.isIPv4(norm)) {
    const [a, b] = norm.split('.').map(Number);
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    return false;
  }

  const lower = norm.toLowerCase();
  if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }
  return false;
}

/**
 * Verifica se la richiesta proviene da localhost o dalla rete locale (LAN).
 */
function checkLocalNetworkAccess(reqUrl, remoteAddress) {
  const ip = normalizeIp(remoteAddress);
  const allowPublic = process.env.ALLOW_PUBLIC_ACCESS === 'true';
  const allowLanDashboard = process.env.ALLOW_LAN_DASHBOARD !== 'false';

  if (allowPublic) {
    return { allowed: true, ip };
  }

  if (isLoopbackIp(ip)) {
    return { allowed: true, ip };
  }

  // L'endpoint My Data DIY in sola lettura (GET /api/mydata/feed.json) e il webhook in ingresso
  // sono raggiungibili dai dispositivi sulla stessa rete locale (LAN).
  if (isPrivateLanIp(ip)) {
    if (reqUrl.startsWith('/api/mydata/feed.json') || allowLanDashboard) {
      return { allowed: true, ip };
    }
    logger.warn('SICUREZZA', `Accesso dashboard da IP LAN ${ip} bloccato perché ALLOW_LAN_DASHBOARD=false`);
    return {
      allowed: false,
      ip,
      reason: 'L’accesso alla dashboard è attualmente ristretto solo a questo PC (localhost).'
    };
  }

  logger.warn('SICUREZZA', `Tentativo di accesso bloccato da IP non locale: ${ip}`);
  return {
    allowed: false,
    ip,
    reason: 'Accesso consentito esclusivamente dalla rete locale (LAN / localhost).'
  };
}

module.exports = {
  normalizeIp,
  isLoopbackIp,
  isPrivateLanIp,
  checkLocalNetworkAccess
};
