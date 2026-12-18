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

// Colonne commune : les ISBN d'une liste, dans l'ordre du client.
const ISBNS_IN_ORDER = `
  COALESCE((SELECT array_agg(s.isbn ORDER BY s.rang) FROM souhaite s WHERE s.id_liste = ls.id_liste), '{}') AS isbns`;

// Listes d'UN client, de la plus récente à la plus ancienne.
// Pourquoi filtrer par id_client ici : la requête ne peut renvoyer que les
// listes du client de la session (AB1).
export async function findClientWishlistsPage(clientId, { limit, offset }) {
  const pool = getPool();
  const [{ rows: [count] }, { rows }] = await Promise.all([
    pool.query('SELECT count(*)::int AS total FROM liste_souhaits WHERE id_client = $1', [clientId]),
    pool.query(
      `SELECT ls.id_liste, ls.date_heure, ${ISBNS_IN_ORDER}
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
// Pourquoi deux requêtes écrites en entier plutôt qu'un sens concaténé :
// aucune valeur reçue n'entre dans le texte SQL, même un simple mot-clé.
// Seuls le nom et le prénom du client sont lus (jamais le numéro national).
const ALL_WISHLISTS = {
  newest: 'ORDER BY ls.date_heure DESC, ls.id_liste',
  oldest: 'ORDER BY ls.date_heure ASC, ls.id_liste',
};

export async function findAllWishlistsPage({ order, limit, offset }) {
  const pool = getPool();
  const [{ rows: [count] }, { rows }] = await Promise.all([
    pool.query('SELECT count(*)::int AS total FROM liste_souhaits'),
    pool.query(
      `SELECT ls.id_liste, ls.date_heure, c.id_client, c.nom, c.prenom, ${ISBNS_IN_ORDER}
         FROM liste_souhaits ls
         JOIN client c ON c.id_client = ls.id_client
        ${ALL_WISHLISTS[order] ?? ALL_WISHLISTS.newest}
        LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
  ]);
  return { total: count.total, rows };
}
