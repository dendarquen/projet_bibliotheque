// Accès SQL des recommandations (F6) : contexte transmis à l'IA, quota,
// enregistrement des suggestions (Suggestions) et des livres liés (Associer).
//
// Pourquoi des lectures dédiées et paramétrées : l'IA n'accède jamais à la
// base ; le serveur extrait lui-même le strict nécessaire (titres, catégories,
// ISBN), sans aucune donnée d'identification du client (ADR-005, ADR-006).

import { getPool } from '../db/pool.js';

export const QUOTA_LIMIT = 3;
// Bornes d'ADR-005 : assez pour un bon choix, assez peu pour limiter le coût
// (jetons envoyés) et ce qui sort du serveur.
const HISTORY_LIMIT = 50;
const CANDIDATE_LIMIT = 100;

// Verrou sur la fiche du client. Pourquoi : deux demandes simultanées du même
// client passent l'une APRÈS l'autre dans le contrôle de quota ; la seconde
// compte donc la ligne insérée par la première (AB3).
export async function lockClient(db, clientId) {
  const { rowCount } = await db.query('SELECT 1 FROM client WHERE id_client = $1 FOR UPDATE', [clientId]);
  return rowCount === 1;
}

// Livres déjà empruntés (en cours ou rendus), du plus récent au plus ancien.
export async function findLoanHistory(db, clientId) {
  const { rows } = await db.query(
    `SELECT l.titre AS title, c.libelle AS category
       FROM emprunt e
       JOIN concerne co ON co.id_emprunt = e.id_emprunt
       JOIN exemplaire x ON x.id_exemplaire = co.id_exemplaire
       JOIN livre l ON l.isbn = x.isbn
       JOIN categorie c ON c.id_categorie = l.id_categorie
      WHERE e.id_client = $1
      GROUP BY l.isbn, l.titre, c.libelle
      ORDER BY max(e.date_emprunt) DESC, l.titre
      LIMIT ${HISTORY_LIMIT}`,
    [clientId],
  );
  return rows;
}

// Livres candidats : jamais empruntés par ce client, non retirés, avec au
// moins un exemplaire (sinon impossible à emprunter, même plus tard). Ceux des
// catégories déjà lues passent en premier ; puis les disponibles maintenant.
export async function findCandidates(db, clientId) {
  const { rows } = await db.query(
    `WITH lus AS (
       SELECT DISTINCT x.isbn, l.id_categorie
         FROM emprunt e
         JOIN concerne co ON co.id_emprunt = e.id_emprunt
         JOIN exemplaire x ON x.id_exemplaire = co.id_exemplaire
         JOIN livre l ON l.isbn = x.isbn
        WHERE e.id_client = $1)
     SELECT l.isbn, l.titre AS title, c.libelle AS category
       FROM livre l
       JOIN categorie c ON c.id_categorie = l.id_categorie
       JOIN livre_disponibilite d ON d.isbn = l.isbn
      WHERE NOT l.retire
        AND d.exemplaires_total > 0
        AND l.isbn NOT IN (SELECT isbn FROM lus)
      ORDER BY (l.id_categorie IN (SELECT id_categorie FROM lus)) DESC,
               (d.exemplaires_disponibles > 0) DESC,
               l.titre
      LIMIT ${CANDIDATE_LIMIT}`,
    [clientId],
  );
  return rows;
}

// État du quota sur 24 h GLISSANTES (ADR-003), calculé par la base : même
// horloge pour toutes les instances de l'API, impossible à fausser côté client
// (cookies effacés, autre IP : AB5).
export async function findQuotaWindow(db, clientId) {
  const { rows: [row] } = await db.query(
    `SELECT count(*)::int AS used,
            min(date_heure) + interval '24 hours' AS next_available_at
       FROM suggestions
      WHERE id_client = $1 AND date_heure > now() - interval '24 hours'`,
    [clientId],
  );
  return row;
}

// Enregistre la demande (= décompte du quota). Le CHECK 1..3 de la table reste
// le dernier rempart si le contrôle applicatif avait un défaut.
export async function insertSuggestion(db, { clientId, attempt }) {
  const { rows: [row] } = await db.query(
    `INSERT INTO suggestions (nombre_demande_suggestion, id_client)
     VALUES ($1, $2)
     RETURNING id_suggestion, date_heure, nombre_demande_suggestion`,
    [attempt, clientId],
  );
  return row;
}

// Liens Associer. Pourquoi INSERT … SELECT FROM livre : un livre supprimé entre
// la lecture des candidats et cet enregistrement est simplement ignoré, au lieu
// de faire échouer toute la demande sur une clé étrangère.
export async function insertSuggestedBooks(db, { suggestionId, isbns }) {
  const { rows } = await db.query(
    `INSERT INTO associer (id_suggestion, isbn)
     SELECT $1, l.isbn FROM livre l WHERE l.isbn = ANY($2::varchar[])
     RETURNING isbn`,
    [suggestionId, isbns],
  );
  return rows.map((row) => row.isbn);
}

// Détails affichables d'une liste de livres (titre, catégorie, auteurs,
// disponibilité). Un livre retiré est présenté comme indisponible.
export async function findBooksDetails(isbns, db = getPool()) {
  if (isbns.length === 0) return [];
  const { rows } = await db.query(
    `SELECT l.isbn, l.titre AS title, c.libelle AS category,
            (NOT l.retire AND d.exemplaires_disponibles > 0) AS available,
            COALESCE(array_agg(btrim(a.prenom || ' ' || a.nom) ORDER BY a.nom, a.prenom)
                     FILTER (WHERE a.id_auteur IS NOT NULL), '{}') AS authors
       FROM livre l
       JOIN categorie c ON c.id_categorie = l.id_categorie
       JOIN livre_disponibilite d ON d.isbn = l.isbn
       LEFT JOIN ecrit e ON e.isbn = l.isbn
       LEFT JOIN auteur a ON a.id_auteur = e.id_auteur
      WHERE l.isbn = ANY($1::varchar[])
      GROUP BY l.isbn, l.titre, c.libelle, l.retire, d.exemplaires_disponibles`,
    [isbns],
  );
  return rows;
}

export async function countSuggestions(clientId) {
  const { rows: [row] } = await getPool().query(
    'SELECT count(*)::int AS total FROM suggestions WHERE id_client = $1',
    [clientId],
  );
  return row.total;
}

// Historique d'un client, du plus récent au plus ancien, avec les ISBN liés.
// Pourquoi filtrer par id_client ici : la requête ne peut renvoyer que les
// suggestions du client de la session (AB1).
export async function findSuggestionsPage(clientId, { limit, offset }) {
  const { rows } = await getPool().query(
    `SELECT s.id_suggestion, s.date_heure, s.nombre_demande_suggestion,
            COALESCE(array_agg(a.isbn ORDER BY a.isbn) FILTER (WHERE a.isbn IS NOT NULL), '{}') AS isbns
       FROM suggestions s
       LEFT JOIN associer a ON a.id_suggestion = s.id_suggestion
      WHERE s.id_client = $1
      GROUP BY s.id_suggestion
      ORDER BY s.date_heure DESC, s.id_suggestion DESC
      LIMIT $2 OFFSET $3`,
    [clientId, limit, offset],
  );
  return rows;
}
