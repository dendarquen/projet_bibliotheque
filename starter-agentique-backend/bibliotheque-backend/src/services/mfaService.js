// Règles de la double authentification du bibliothécaire (audit OWASP du
// 2026-12-21, contrôle 7.2 ; décisions : TOTP sans dépendance, codes de secours).
//
// Activation en deux temps : la clé est remise (startSetup), puis confirmée
// par un premier code du téléphone (confirmSetup) ; seulement alors la MFA
// devient active et les codes de secours sont remis, une seule fois.
// Pourquoi confirmer : une clé mal recopiée bloquerait le compte à la
// connexion suivante ; le premier code prouve que le téléphone est prêt.
// Ce service ne connaît ni Express ni la session : la route s'en charge.

import { randomInt } from 'node:crypto';
import {
  activateTotp,
  consumeRecoveryCode,
  consumeTotpStep,
  countUnusedRecoveryCodes,
  findTotp,
  setPendingTotpSecret,
} from '../repositories/mfaRepository.js';
import { createKeyedHash, createSecretBox } from '../security/fieldCrypto.js';
import { base32Encode, generateTotpSecret, otpauthUri, verifyTotp } from '../security/totp.js';

export const RECOVERY_CODE_COUNT = 10;
// Alphabet sans caractères ambigus (ni 0/O, ni 1/I/L) : un code recopié à la
// main depuis le papier ne doit pas être mal lu.
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ISSUER = 'Bibliothèque';

// Un code de secours : 10 caractères (≈ 49 bits), affiché « ABCDE-FGHJK ».
function generateRecoveryCode() {
  let code = '';
  for (let i = 0; i < 10; i += 1) code += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

// Saisie tolérante : minuscules, espaces et tirets acceptés.
export function normalizeRecoveryCode(input) {
  return String(input).toUpperCase().replace(/[\s-]/g, '');
}

// masterKey : DATA_ENCRYPTION_KEY (des sous-clés propres en sont dérivées).
export function createMfaService({ masterKey }) {
  const box = createSecretBox(masterKey, 'totp');
  const hashRecoveryCode = createKeyedHash(masterKey, 'code-secours');

  return {
    // Remet une nouvelle clé (activation non encore confirmée). Renvoie
    // { secret, otpauthUri } ou null si la MFA est déjà active.
    async startSetup(account) {
      const secret = generateTotpSecret();
      if (!(await setPendingTotpSecret(account.id_compte, box.encrypt(secret)))) return null;
      const secretBase32 = base32Encode(secret);
      return { secret: secretBase32, otpauthUri: otpauthUri(secretBase32, { issuer: ISSUER, accountName: account.email }) };
    },

    // Confirme l'activation avec un premier code. Renvoie la liste des codes
    // de secours (en clair, UNE seule fois), ou { error } :
    // 'no_pending_setup' (aucune clé remise ou déjà active) / 'bad_code'.
    async confirmSetup(account, code) {
      const totp = await findTotp(account.id_compte);
      if (!totp?.totp_secret_chiffre || totp.totp_actif) return { error: 'no_pending_setup' };
      const step = verifyTotp(box.decrypt(totp.totp_secret_chiffre), code);
      if (step === null) return { error: 'bad_code' };
      const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
      const activated = await activateTotp(account.id_compte, {
        step,
        recoveryCodeHashes: recoveryCodes.map((value) => hashRecoveryCode(normalizeRecoveryCode(value))),
      });
      return activated ? { recoveryCodes } : { error: 'no_pending_setup' };
    },

    // Second facteur à la connexion : code à 6 chiffres du téléphone, ou code
    // de secours. Renvoie { ok, method, recoveryCodesLeft? }.
    async verifyLogin(accountId, code) {
      const totp = await findTotp(accountId);
      if (!totp?.totp_actif) return { ok: false };
      if (/^\d{6}$/.test(code)) {
        const lastStep = totp.totp_dernier_pas === null ? null : Number(totp.totp_dernier_pas);
        const step = verifyTotp(box.decrypt(totp.totp_secret_chiffre), code, { lastStep });
        // consumeTotpStep : la période n'est acceptée qu'une fois, même si
        // deux connexions arrivent au même instant avec le même code.
        return { ok: step !== null && (await consumeTotpStep(accountId, step)), method: 'totp' };
      }
      const used = await consumeRecoveryCode(accountId, hashRecoveryCode(normalizeRecoveryCode(code)));
      if (!used) return { ok: false, method: 'recovery_code' };
      return { ok: true, method: 'recovery_code', recoveryCodesLeft: await countUnusedRecoveryCodes(accountId) };
    },
  };
}
