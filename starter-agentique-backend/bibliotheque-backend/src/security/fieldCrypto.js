// Chiffrement du numéro national et calcul de son empreinte (ADR-006).
//
// Pourquoi chiffrer dans l'application plutôt que compter sur la base : une
// sauvegarde, un export ou un accès SQL indu ne révèle que des octets
// illisibles ; la clé reste hors de la base, dans le .env du serveur.
// Pourquoi une empreinte en plus : un chiffrement correct est aléatoire (deux
// chiffrements du même numéro diffèrent), il ne permet donc ni de rechercher un
// client ni de garantir l'unicité. L'empreinte HMAC, elle, est stable mais
// irréversible sans la clé.

import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

const CIPHER = 'aes-256-gcm';
const IV_LENGTH = 12; // Taille recommandée pour GCM.
const TAG_LENGTH = 16;

// Pourquoi dériver deux sous-clés (HKDF) d'une seule clé maîtresse : utiliser la
// même clé pour chiffrer et pour signer est une mauvaise pratique ; la
// dérivation donne deux clés indépendantes sans ajouter de secret à gérer.
function deriveKey(masterKey, purpose) {
  return Buffer.from(hkdfSync('sha256', masterKey, Buffer.alloc(0), `bibliotheque:${purpose}`, 32));
}

// Pourquoi normaliser : « 85.07.30-033.28 » et « 85073003328 » sont le même
// numéro ; sans normalisation, la même personne aurait deux empreintes et
// pourrait être inscrite deux fois.
export function normalizeNationalNumber(value) {
  return String(value).replace(/\D/g, '');
}

export function createFieldCrypto(masterKey) {
  const encryptionKey = deriveKey(masterKey, 'chiffrement-numero-national');
  const fingerprintKey = deriveKey(masterKey, 'empreinte-numero-national');

  return Object.freeze({
    // Sortie : IV | étiquette d'authentification | texte chiffré, dans un seul
    // BYTEA. Pourquoi GCM : il détecte toute modification des octets stockés
    // (le déchiffrement échoue au lieu de rendre une valeur altérée).
    encrypt(plainText) {
      const iv = randomBytes(IV_LENGTH);
      const cipher = createCipheriv(CIPHER, encryptionKey, iv);
      const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
    },

    decrypt(payload) {
      const iv = payload.subarray(0, IV_LENGTH);
      const tag = payload.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
      const decipher = createDecipheriv(CIPHER, encryptionKey, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(payload.subarray(IV_LENGTH + TAG_LENGTH)), decipher.final()]).toString('utf8');
    },

    // 64 caractères hexadécimaux, format imposé par la contrainte
    // client_empreinte_format de la migration 001.
    fingerprint(nationalNumber) {
      return createHmac('sha256', fingerprintKey).update(normalizeNationalNumber(nationalNumber)).digest('hex');
    },
  });
}

// Coffre générique pour un autre secret que le numéro national (clé TOTP du
// bibliothécaire, audit OWASP 7.2) : même chiffrement authentifié, mais SOUS-CLÉ
// PROPRE à l'usage (`purpose`). Pourquoi : une sous-clé par usage limite les
// dégâts d'une erreur et empêche de faire passer un chiffré pour un autre.
export function createSecretBox(masterKey, purpose) {
  const key = deriveKey(masterKey, `chiffrement-${purpose}`);
  return Object.freeze({
    encrypt(plain) {
      const iv = randomBytes(IV_LENGTH);
      const cipher = createCipheriv(CIPHER, key, iv);
      const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
    },
    decrypt(payload) {
      const decipher = createDecipheriv(CIPHER, key, payload.subarray(0, IV_LENGTH));
      decipher.setAuthTag(payload.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH));
      return Buffer.concat([decipher.update(payload.subarray(IV_LENGTH + TAG_LENGTH)), decipher.final()]);
    },
  });
}

// Empreinte HMAC-SHA-256 avec une sous-clé propre à l'usage (codes de secours,
// audit OWASP 7.2). Pourquoi un HMAC plutôt qu'Argon2 : les codes sont tirés au
// hasard (assez longs pour ne pas être devinés) ; la clé, hors de la base, rend
// toute recherche hors ligne impossible, et l'empreinte permet de retrouver un
// code en une seule requête.
export function createKeyedHash(masterKey, purpose) {
  const key = deriveKey(masterKey, `empreinte-${purpose}`);
  return (value) => createHmac('sha256', key).update(value).digest('hex');
}
