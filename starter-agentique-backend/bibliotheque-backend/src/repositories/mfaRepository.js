// Accès SQL de la double authentification (migration 009, audit OWASP 7.2).
//
// Requêtes paramétrées uniquement. Les opérations « à usage unique » (période
// TOTP, code de secours) sont faites en UNE requête conditionnelle : deux
// connexions simultanées avec le même code ne peuvent pas réussir toutes les
// deux (la seconde ne trouve plus rien à mettre à jour).

import { getPool, withTransaction } from '../db/pool.js';

// Clé, état et dernière période acceptée d'un compte.
export async function findTotp(accountId) {
  const { rows: [row] } = await getPool().query(
    'SELECT totp_secret_chiffre, totp_actif, totp_dernier_pas FROM compte WHERE id_compte = $1',
    [accountId],
  );
  return row;
}

// Début d'activation : nouvelle clé (chiffrée), pas encore active.
// Pourquoi « AND NOT totp_actif » : une MFA déjà active ne peut pas être
// remplacée par cette route (sinon une session volée suffirait à la détourner).
export async function setPendingTotpSecret(accountId, encryptedSecret) {
  const { rowCount } = await getPool().query(
    `UPDATE compte SET totp_secret_chiffre = $2, totp_dernier_pas = NULL
      WHERE id_compte = $1 AND role = 'bibliothecaire' AND NOT totp_actif`,
    [accountId, encryptedSecret],
  );
  return rowCount === 1;
}

// Fin d'activation : MFA active, période du code de confirmation consommée,
// codes de secours remplacés ; tout ou rien.
export async function activateTotp(accountId, { step, recoveryCodeHashes }) {
  return withTransaction(async (db) => {
    const { rowCount } = await db.query(
      `UPDATE compte SET totp_actif = true, totp_dernier_pas = $2
        WHERE id_compte = $1 AND totp_secret_chiffre IS NOT NULL AND NOT totp_actif`,
      [accountId, step],
    );
    if (rowCount !== 1) return false;
    await db.query('DELETE FROM code_secours WHERE id_compte = $1', [accountId]);
    await db.query(
      'INSERT INTO code_secours (id_compte, code_empreinte) SELECT $1, unnest($2::char(64)[])',
      [accountId, recoveryCodeHashes],
    );
    return true;
  });
}

// Consomme une période TOTP : réussit seulement si elle est postérieure à la
// dernière acceptée (un code ne sert qu'une fois, même en cas de course).
export async function consumeTotpStep(accountId, step) {
  const { rowCount } = await getPool().query(
    `UPDATE compte SET totp_dernier_pas = $2
      WHERE id_compte = $1 AND totp_actif AND (totp_dernier_pas IS NULL OR totp_dernier_pas < $2)`,
    [accountId, step],
  );
  return rowCount === 1;
}

// Consomme un code de secours non encore utilisé ; renvoie vrai si c'est le cas.
export async function consumeRecoveryCode(accountId, codeHash) {
  const { rowCount } = await getPool().query(
    `UPDATE code_secours SET date_utilisation = now()
      WHERE id_compte = $1 AND code_empreinte = $2 AND date_utilisation IS NULL`,
    [accountId, codeHash],
  );
  return rowCount === 1;
}

export async function countUnusedRecoveryCodes(accountId) {
  const { rows: [row] } = await getPool().query(
    'SELECT count(*)::int AS n FROM code_secours WHERE id_compte = $1 AND date_utilisation IS NULL',
    [accountId],
  );
  return row.n;
}
