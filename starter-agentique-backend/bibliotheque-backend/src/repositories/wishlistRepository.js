// Accès SQL des listes de souhaits (demande du 2026-12-18) : tables
// liste_souhaits et souhaite (migration 006).
//
// Pourquoi des requêtes paramétrées uniquement ($1, $2…) : aucune valeur reçue
// n'est jamais concaténée dans le SQL (A05, injection).

import { getPool } from '../db/pool.js';

// Limites décidées le 2026-12-18 contre le remplissage massif de la base.
export const MAX_BOOKS_PER_WISHLIST = 10;
export const WISHLIST_DAILY_LIMIT = 5;

// Verrou sur la fiche du client. Pourquoi : deux validations simultanées du
// même client passent l'une APRÈS l'autre dans le contrôle de la limite ; la
// seconde compte donc la liste insérée par la première (même parade qu'AB3).
export async function lockClient(db, clientId) {
  const { rowCount } = await db.query('SELECT 1 FROM client WHERE id_client = $1 FOR UPDATE', [clientId]);
  return rowCount === 1;
}

// Listes validées par le client dans les 24 dernières heures GLISSANTES, et
// l'heure à laquelle la plus ancienne sort du décompte. Horloge de la base.
export async function findDailyWindow(db, clientId) {
  const { rows: [row] } = await db.query(
    `SELECT count(*)::int AS used,
            min(date_heure) + interval '24 hours' AS next_available_at
       FROM liste_souhaits
      WHERE id_client = $1 AND date_heure > now() - interval '24 hours'`,
    [clientId],
  );
  return row;
}

// ISBN de la demande qui sont EFFECTIVEMENT disponibles maintenant : livre
// existant, non retiré, au moins un exemplaire sans prêt en cours.
// Pourquoi verrouiller les livres (FOR SHARE) : un bibliothécaire ne peut pas
// retirer ou supprimer l'un d'eux pendant l'enregistrement de la liste.
// La règle de disponibilité reste celle, unique, de la vue livre_disponibilite.
export async function findAvailableIsbns(db, isbns) {
  await db.query('SELECT 1 FROM livre WHERE isbn = ANY($1::varchar[]) FOR SHARE', [isbns]);
  const { rows } = await db.query(
    `SELECT l.isbn
       FROM livre l
       JOIN livre_disponibilite d ON d.isbn = l.isbn
      WHERE l.isbn = ANY($1::varchar[])
        AND NOT l.retire
        AND d.exemplaires_disponibles > 0`,
    [isbns],
  );
  return new Set(rows.map((row) => row.isbn));
}

export async function insertWishlist(db, clientId) {
  const { rows: [row] } = await db.query(
    'INSERT INTO liste_souhaits (id_client) VALUES ($1) RETURNING id_liste, date_heure',
    [clientId],
  );
  return row;
}

// Livres de la liste ; le rang suit l'ordre reçu (1 = premier souhait).
export async function insertWishedBooks(db, { wishlistId, isbns }) {
  await db.query(
    `INSERT INTO souhaite (id_liste, isbn, rang)
     SELECT $1, t.isbn, t.rang
       FROM unnest($2::varchar[]) WITH ORDINALITY AS t(isbn, rang)`,
    [wishlistId, isbns],
  );
}

// Colonnes communes d'une liste : sa date de traitement, et ses lignes dans
// l'ordre du client, chacune avec son résultat et sa réservation éventuelle.
// Pourquoi l'état de la réservation calculé ici : « en cours » dépend de
// l'heure de la base (expiration après 7 jours sans tâche planifiée).
const WISHLIST_COLUMNS = `
  ls.id_liste, ls.date_heure, ls.date_traitement,
  COALESCE((
    SELECT json_agg(json_build_object(
             'isbn', s.isbn,
             'outcome', s.resultat,
             'reservationId', r.id_reservation,
             'copyNumber', x.numero_exemplaire,
             'expiresAt', r.date_expiration,
             'status', CASE
                         WHEN r.id_reservation IS NULL THEN NULL
                         WHEN r.date_fin IS NULL AND r.date_expiration > now() THEN 'active'
                         WHEN r.date_fin IS NULL THEN 'expire'
                         ELSE r.motif_fin
                       END)
           ORDER BY s.rang)
      FROM souhaite s
      LEFT JOIN reservation r ON r.id_liste = s.id_liste AND r.isbn = s.isbn
      LEFT JOIN exemplaire x ON x.id_exemplaire = r.id_exemplaire
     WHERE s.id_liste = ls.id_liste), '[]') AS lines`;

// Tête de la file d'attente : la plus ancienne liste non actée. Pourquoi
// id_liste en second critère : deux listes de la même microseconde gardent
// quand même un ordre stable, le même partout.
const NEXT_PENDING = `
  (SELECT p.id_liste FROM liste_souhaits p
    WHERE p.date_traitement IS NULL
    ORDER BY p.date_heure, p.id_liste
    LIMIT 1)`;

// Listes d'UN client, de la plus récente à la plus ancienne.
// Pourquoi filtrer par id_client ici : la requête ne peut renvoyer que les
// listes du client de la session (AB1).
export async function findClientWishlistsPage(clientId, { limit, offset }) {
  const pool = getPool();
  const [{ rows: [count] }, { rows }] = await Promise.all([
    pool.query('SELECT count(*)::int AS total FROM liste_souhaits WHERE id_client = $1', [clientId]),
    pool.query(
      `SELECT ${WISHLIST_COLUMNS}
         FROM liste_souhaits ls
        WHERE ls.id_client = $1
        ORDER BY ls.date_heure DESC, ls.id_liste
        LIMIT $2 OFFSET $3`,
      [clientId, limit, offset],
    ),
  ]);
  return { total: count.total, rows };
}

// Listes de TOUS les clients (bibliothécaire), ordonnées par date et heure.
// Pourquoi des fragments écrits en entier, choisis dans une table fixe : aucune
// valeur reçue n'entre dans le texte SQL, même un simple mot-clé.
// Seuls le nom et le prénom du client sont lus (jamais le numéro national).
const ORDERS = {
  newest: 'ORDER BY ls.date_heure DESC, ls.id_liste DESC',
  oldest: 'ORDER BY ls.date_heure ASC, ls.id_liste ASC',
};
const STATUSES = {
  all: '',
  pending: 'WHERE ls.date_traitement IS NULL',
  processed: 'WHERE ls.date_traitement IS NOT NULL',
};

const ALL_WISHLISTS_SELECT = `
  SELECT ${WISHLIST_COLUMNS}, c.id_client, c.nom, c.prenom,
         (ls.id_liste = ${NEXT_PENDING}) AS is_next
    FROM liste_souhaits ls
    JOIN client c ON c.id_client = ls.id_client`;

export async function findAllWishlistsPage({ status, order, limit, offset }) {
  const pool = getPool();
  const where = STATUSES[status] ?? STATUSES.all;
  const [{ rows: [count] }, { rows }] = await Promise.all([
    pool.query(`SELECT count(*)::int AS total FROM liste_souhaits ls ${where}`),
    pool.query(`${ALL_WISHLISTS_SELECT} ${where} ${ORDERS[order] ?? ORDERS.newest} LIMIT $1 OFFSET $2`, [limit, offset]),
  ]);
  return { total: count.total, rows };
}

// Une liste (bibliothécaire), relue après son traitement.
export async function findWishlistForLibrarian(db, wishlistId) {
  const { rows: [row] } = await db.query(`${ALL_WISHLISTS_SELECT} WHERE ls.id_liste = $1`, [wishlistId]);
  return row;
}

// --- Traitement des listes (migration 007) ------------------------------------

// Verrou applicatif propre au traitement des listes, libéré à la fin de la
// transaction. Pourquoi : deux bibliothécaires qui actent en même temps
// passent l'un APRÈS l'autre ; le second voit la file mise à jour par le
// premier. Pourquoi un nombre fixe : il identifie ce verrou dans toute la base
// (aucune autre partie de l'application n'utilise de verrou applicatif).
const PROCESSING_LOCK_KEY = 2026121801;

export async function lockProcessing(db) {
  await db.query('SELECT pg_advisory_xact_lock($1)', [PROCESSING_LOCK_KEY]);
}

// Clôt les réservations arrivées à expiration (7 jours). Pourquoi avant de
// réserver : l'index unique n'admet qu'une réservation non close par
// exemplaire ; une réservation expirée mais non close bloquerait la copie.
export async function closeExpiredReservations(db) {
  await db.query(
    `UPDATE reservation SET date_fin = date_expiration, motif_fin = 'expire'
      WHERE date_fin IS NULL AND date_expiration <= now()`,
  );
}

export async function lockWishlist(db, wishlistId) {
  const { rows: [row] } = await db.query(
    'SELECT id_liste, id_client, date_traitement FROM liste_souhaits WHERE id_liste = $1 FOR UPDATE',
    [wishlistId],
  );
  return row;
}

export async function findNextPendingId(db) {
  const { rows: [row] } = await db.query(`SELECT ${NEXT_PENDING} AS id_liste`);
  return row.id_liste;
}

export async function findWishedIsbns(db, wishlistId) {
  const { rows } = await db.query('SELECT isbn FROM souhaite WHERE id_liste = $1 ORDER BY rang', [wishlistId]);
  return rows.map((row) => row.isbn);
}

// Réserve, pour ce client, le premier exemplaire libre du livre (plus petit
// numéro) ; renvoie true si une réservation a été faite.
// Pourquoi verrouiller d'abord TOUTES les copies du livre, puis chercher dans
// une seconde requête : un prêt en cours de validation sur l'une d'elles est
// attendu ; la seconde requête (nouvelle photographie) voit alors ce prêt et
// ne réserve pas une copie qui vient de sortir.
export async function reserveFirstFreeCopy(db, { wishlistId, isbn, clientId }) {
  await db.query('SELECT 1 FROM exemplaire WHERE isbn = $1 ORDER BY numero_exemplaire FOR UPDATE', [isbn]);
  const { rows: [free] } = await db.query(
    `SELECT id_exemplaire FROM exemplaire_disponibilite
      WHERE isbn = $1 AND disponible
      ORDER BY numero_exemplaire
      LIMIT 1`,
    [isbn],
  );
  if (free) {
    await db.query(
      'INSERT INTO reservation (id_exemplaire, id_client, id_liste, isbn) VALUES ($1, $2, $3, $4)',
      [free.id_exemplaire, clientId, wishlistId, isbn],
    );
  }
  await db.query('UPDATE souhaite SET resultat = $3 WHERE id_liste = $1 AND isbn = $2', [
    wishlistId,
    isbn,
    free ? 'reserve' : 'non_honore',
  ]);
  return Boolean(free);
}

export async function markProcessed(db, { wishlistId, accountId }) {
  await db.query(
    'UPDATE liste_souhaits SET date_traitement = now(), id_compte_traitement = $2 WHERE id_liste = $1',
    [wishlistId, accountId],
  );
}

// --- Réservations en cours (bibliothécaire) -----------------------------------

const ACTIVE = 'r.date_fin IS NULL AND r.date_expiration > now()';

// Réservations en cours, celles qui expirent le plus tôt d'abord (à préparer
// ou à relancer en priorité).
export async function findActiveReservationsPage({ limit, offset }) {
  const pool = getPool();
  const [{ rows: [count] }, { rows }] = await Promise.all([
    pool.query(`SELECT count(*)::int AS total FROM reservation r WHERE ${ACTIVE}`),
    pool.query(
      `SELECT r.id_reservation, r.date_reservation, r.date_expiration, r.isbn, l.titre,
              x.numero_exemplaire, c.id_client, c.nom, c.prenom
         FROM reservation r
         JOIN exemplaire x ON x.id_exemplaire = r.id_exemplaire
         JOIN livre l ON l.isbn = r.isbn
         JOIN client c ON c.id_client = r.id_client
        WHERE ${ACTIVE}
        ORDER BY r.date_expiration, r.id_reservation
        LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
  ]);
  return { total: count.total, rows };
}

// Annule une réservation EN COURS ; renvoie false si elle n'existe pas ou
// n'est plus en cours (déjà empruntée, annulée ou expirée).
export async function cancelReservation(db, reservationId) {
  const { rowCount } = await db.query(
    `UPDATE reservation r SET date_fin = now(), motif_fin = 'annule'
      WHERE r.id_reservation = $1 AND ${ACTIVE}`,
    [reservationId],
  );
  return rowCount === 1;
}

export async function reservationExists(db, reservationId) {
  const { rowCount } = await db.query('SELECT 1 FROM reservation WHERE id_reservation = $1', [reservationId]);
  return rowCount === 1;
}
