// Accès SQL aux fiches clients et à leur compte (F4).
//
// Pourquoi les listes ne lisent jamais numero_national_chiffre : la colonne
// n'est sélectionnée que pour le détail d'UNE fiche (où elle est masquée) ;
// une liste ne peut donc pas exposer les numéros, même par erreur (AB17).
// Requêtes paramétrées uniquement (A05).

import { getPool } from '../db/pool.js';

function containsPattern(text) {
  return text ? `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
}

// $1 : motif nom/prénom/e-mail ; $2 : empreinte d'un numéro national exact.
const CLIENT_FILTER = `
  WHERE ($1::text IS NULL
         OR unaccent(prenom || ' ' || nom) ILIKE unaccent($1)
         OR unaccent(nom || ' ' || prenom) ILIKE unaccent($1)
         OR adresse_mail ILIKE $1)
    AND ($2::text IS NULL OR numero_national_empreinte = $2)`;

export async function countClients({ search, fingerprint }) {
  const { rows: [row] } = await getPool().query(
    `SELECT count(*)::int AS total FROM client ${CLIENT_FILTER}`,
    [containsPattern(search), fingerprint ?? null],
  );
  return row.total;
}

export async function findClientsPage({ search, fingerprint, limit, offset }) {
  const { rows } = await getPool().query(
    `SELECT id_client, nom, prenom, adresse_mail, commune FROM client ${CLIENT_FILTER}
      ORDER BY nom, prenom, id_client
      LIMIT $3 OFFSET $4`,
    [containsPattern(search), fingerprint ?? null, limit, offset],
  );
  return rows;
}

const CLIENT_DETAIL_COLUMNS = `id_client, nom, prenom, rue, numero, code_postal, commune, adresse_mail,
       numero_national_chiffre, date_creation`;

export async function findClientById(clientId, db = getPool()) {
  const { rows: [row] } = await db.query(`SELECT ${CLIENT_DETAIL_COLUMNS} FROM client WHERE id_client = $1`, [clientId]);
  return row;
}

// Doublons à signaler AVANT d'écrire, pour un message précis par champ.
// Pourquoi chercher l'e-mail aussi dans compte : l'e-mail du client est son
// identifiant de connexion ; il ne doit pas déjà servir à un autre compte
// (bibliothécaire compris). `exceptClientId` exclut la fiche modifiée.
// Pourquoi « $3 IS NULL OR … » et pas seulement « IS DISTINCT FROM $3 » : à la
// création, $3 est NULL ; or le compte bibliothécaire a aussi id_client NULL, et
// « NULL IS DISTINCT FROM NULL » est faux : son e-mail échappait au contrôle.
export async function findDuplicates(db, { email, fingerprint, exceptClientId = null }) {
  const { rows: [row] } = await db.query(
    `SELECT EXISTS (SELECT 1 FROM client WHERE adresse_mail = $1 AND ($3::uuid IS NULL OR id_client <> $3))
         OR EXISTS (SELECT 1 FROM compte WHERE email = $1
                                           AND ($3::uuid IS NULL OR id_client IS DISTINCT FROM $3)) AS email_taken,
            ($2::text IS NOT NULL AND EXISTS (SELECT 1 FROM client
                                               WHERE numero_national_empreinte = $2
                                                 AND ($3::uuid IS NULL OR id_client <> $3))) AS national_number_taken`,
    [email, fingerprint ?? null, exceptClientId],
  );
  return row;
}

export async function insertClient(db, client) {
  const { rows: [row] } = await db.query(
    `INSERT INTO client (numero_national_chiffre, numero_national_empreinte, nom, prenom, rue, numero,
                         code_postal, commune, adresse_mail)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id_client`,
    [client.encrypted, client.fingerprint, client.lastName, client.firstName, client.street, client.number,
      client.postalCode, client.city, client.email],
  );
  return row.id_client;
}

// Compte client associé : rôle fixé ici, jamais lu dans la requête (AB4).
// Le mot de passe remis à l'inscription est PROVISOIRE : échéance calculée par
// la base (même horloge pour toutes les instances), renvoyée pour l'affichage.
export async function insertClientAccount(db, { clientId, email, passwordHash, validDays }) {
  const { rows: [row] } = await db.query(
    `INSERT INTO compte (email, mot_de_passe_hash, role, id_client, mot_de_passe_provisoire_expire)
     VALUES ($1, $2, 'client', $3, now() + make_interval(days => $4))
     RETURNING mot_de_passe_provisoire_expire`,
    [email, passwordHash, clientId, validDays],
  );
  return row.mot_de_passe_provisoire_expire;
}

// Nouveau mot de passe provisoire pour le compte d'un client (réinitialisation
// au guichet). Renvoie son échéance, ou undefined si le client n'existe pas.
// Pourquoi version + 1 : toutes les sessions ouvertes avec l'ancien mot de
// passe sont refusées à leur prochaine requête (requireAuth).
export async function resetClientPassword({ clientId, passwordHash, validDays }, db = getPool()) {
  const { rows: [row] } = await db.query(
    `UPDATE compte
        SET mot_de_passe_hash = $2,
            mot_de_passe_provisoire_expire = now() + make_interval(days => $3),
            version_mot_de_passe = version_mot_de_passe + 1,
            echecs_connexion = 0,
            verrouille_jusqu_a = NULL
      WHERE id_client = $1
      RETURNING mot_de_passe_provisoire_expire`,
    [clientId, passwordHash, validDays],
  );
  return row?.mot_de_passe_provisoire_expire;
}

export async function lockClient(db, clientId) {
  const { rowCount } = await db.query('SELECT 1 FROM client WHERE id_client = $1 FOR UPDATE', [clientId]);
  return rowCount === 1;
}

// Mise à jour ; le numéro national n'est remplacé que s'il est fourni
// (COALESCE garde l'ancienne valeur chiffrée et son empreinte sinon).
export async function updateClient(db, clientId, client) {
  await db.query(
    `UPDATE client
        SET nom = $2, prenom = $3, rue = $4, numero = $5, code_postal = $6, commune = $7, adresse_mail = $8,
            numero_national_chiffre = COALESCE($9, numero_national_chiffre),
            numero_national_empreinte = COALESCE($10, numero_national_empreinte)
      WHERE id_client = $1`,
    [clientId, client.lastName, client.firstName, client.street, client.number, client.postalCode, client.city,
      client.email, client.encrypted ?? null, client.fingerprint ?? null],
  );
  // Pourquoi : l'e-mail de la fiche est aussi l'identifiant de connexion ; les
  // deux doivent rester identiques.
  await db.query('UPDATE compte SET email = $2 WHERE id_client = $1', [clientId, client.email]);
}
