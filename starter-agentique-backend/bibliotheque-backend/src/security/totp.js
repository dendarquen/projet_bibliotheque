// Codes à usage unique basés sur le temps (TOTP, RFC 6238), sans dépendance
// (décision du 2026-12-21, audit OWASP 7.2).
//
// Comment ça marche : le serveur et l'application du téléphone partagent une
// clé secrète. Toutes les 30 secondes, chacun calcule HMAC-SHA1(clé, numéro de
// la période) et en extrait 6 chiffres (RFC 4226, « troncature dynamique »).
// Même clé + même heure = même code : le serveur vérifie sans rien envoyer.
// Pourquoi SHA-1 et 6 chiffres / 30 s : ce sont les réglages que toutes les
// applications d'authentification comprennent (Google, Microsoft, FreeOTP…).
// SHA-1 reste sûr dans un HMAC ; la sécurité vient de la clé de 160 bits et
// de la limite d'essais (verrouillage après 5 erreurs).

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
// Tolérance : la période précédente et la suivante sont acceptées aussi, pour
// absorber un léger décalage d'horloge du téléphone ou le temps de saisie.
const WINDOW = 1;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// Encodage base32 (RFC 4648, sans « = ») : format attendu par les applications
// d'authentification pour une clé saisie à la main.
export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

// Clé secrète de 20 octets (160 bits), la taille recommandée par la RFC 4226.
export function generateTotpSecret() {
  return randomBytes(20);
}

// Numéro de la période de 30 s contenant l'instant `nowMs`.
export function stepAt(nowMs) {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);
}

// Code à 6 chiffres d'une période (HOTP, RFC 4226).
export function totpForStep(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', secret).update(counter).digest();
  // Troncature dynamique : les 4 bits de poids faible du dernier octet
  // désignent où lire 31 bits dans le HMAC.
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

// Vérifie un code saisi. Renvoie le numéro de période reconnue, ou null.
// `lastStep` : dernière période déjà acceptée pour ce compte ; une période
// égale ou antérieure est refusée (un code ne sert qu'une fois).
// Pourquoi timingSafeEqual : la durée de comparaison ne révèle pas combien de
// chiffres sont justes.
export function verifyTotp(secret, code, { nowMs = Date.now(), lastStep = null } = {}) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const current = stepAt(nowMs);
  for (let step = current - WINDOW; step <= current + WINDOW; step += 1) {
    if (lastStep !== null && step <= lastStep) continue;
    if (timingSafeEqual(Buffer.from(totpForStep(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}

// Adresse « otpauth:// » : sur un téléphone, elle ouvre directement
// l'application d'authentification avec la clé pré-remplie.
export function otpauthUri(secretBase32, { issuer, accountName }) {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const params = new URLSearchParams({ secret: secretBase32, issuer, algorithm: 'SHA1', digits: String(TOTP_DIGITS), period: String(TOTP_PERIOD_SECONDS) });
  return `otpauth://totp/${label}?${params}`;
}
