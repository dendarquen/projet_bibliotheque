// Accès SQL aux comptes (table compte, ADR-004 ; colonnes de la migration 003).
//
// Requêtes paramétrées uniquement (A05). Le prénom vient de la fiche client :
// seul le minimum utile à l'interface (« Bonjour Alice ») est lu (RGPD).

import { getPool } from '../db/pool.js';

const ACCOUNT_COLUMNS = `
  c.id_compte, c.role, c.actif, c.id_client, c.mot_de_passe_hash,
  c.echecs_connexion, c.verrouille_jusqu_a,
  (c.verrouille_jusqu_a IS NOT NULL AND c.verrouille_jusqu_a > now()) AS verrouille,
  c.version_mot_de_passe, c.totp_actif, c.email,
  (c.mot_de_passe_provisoire_expire IS NOT NULL) AS provisoire,
  (c.mot_de_passe_provisoire_expire IS NOT NULL AND c.mot_de_passe_provisoire_expire <= now()) AS provisoire_expire,
  cl.prenom`;

export async function findAccountByEmail(email) {
  const { rows } = await getPool().query(
    `SELECT ${ACCOUNT_COLUMNS}
       FROM compte c
       LEFT JOIN client cl ON cl.id_client = c.id_client
      WHERE c.email = $1`,
    [email],
  );
  return rows[0];
}

export async function findAccountById(accountId) {
  const { rows } = await getPool().query(
    `SELECT ${ACCOUNT_COLUMNS}
       FROM compte c
       LEFT JOIN client cl ON cl.id_client = c.id_client
      WHERE c.id_compte = $1`,
    [accountId],
  );
  return rows[0];
}

// Enregistre un échec et verrouille le compte au-delà du seuil.
// Pourquoi une seule requête UPDATE : l'incrément est atomique ; dix essais
// simultanés comptent bien pour dix, sans qu'aucun ne se perde (A06).
// Pourquoi repartir de 1 quand un ancien verrou a expiré : sinon le compteur
// resterait au seuil et le premier échec suivant reverrouillerait aussitôt le
// compte pour 15 minutes, pénalisant durablement l'utilisateur légitime.
// (Dans un UPDATE, les expressions lisent les valeurs AVANT modification ;
// le nouveau compteur est donc recalculé dans la seconde expression.)
export async function recordFailedLogin(accountId, { maxFailures, lockMinutes }) {
  const { rows: [row] } = await getPool().query(
    `UPDATE compte
        SET echecs_connexion = CASE
              WHEN verrouille_jusqu_a <= now() THEN 1
              ELSE echecs_connexion + 1
            END,
            verrouille_jusqu_a = CASE
              WHEN (CASE WHEN verrouille_jusqu_a <= now() THEN 1 ELSE echecs_connexion + 1 END) >= $2
                THEN now() + make_interval(mins => $3)
              WHEN verrouille_jusqu_a <= now() THEN NULL
              ELSE verrouille_jusqu_a
            END
      WHERE id_compte = $1
      RETURNING echecs_connexion, verrouille_jusqu_a`,
    [accountId, maxFailures, lockMinutes],
  );
  return row;
}

// Connexion réussie : compteur remis à zéro, date de dernière connexion notée.
export async function recordSuccessfulLogin(accountId) {
  await getPool().query(
    `UPDATE compte
        SET echecs_connexion = 0, verrouille_jusqu_a = NULL, derniere_connexion = now()
      WHERE id_compte = $1`,
    [accountId],
  );
}

// Mot de passe choisi par l'utilisateur : il n'est plus provisoire, la
// version augmente (les AUTRES sessions du compte deviennent invalides, voir
// requireAuth) et le compteur d'échecs repart de zéro. Renvoie la nouvelle
// version, que la session courante retiendra.
export async function updatePassword(accountId, passwordHash) {
  const { rows: [row] } = await getPool().query(
    `UPDATE compte
        SET mot_de_passe_hash = $2,
            mot_de_passe_provisoire_expire = NULL,
            version_mot_de_passe = version_mot_de_passe + 1,
            echecs_connexion = 0,
            verrouille_jusqu_a = NULL
      WHERE id_compte = $1
      RETURNING version_mot_de_passe`,
    [accountId, passwordHash],
  );
  return row.version_mot_de_passe;
}
