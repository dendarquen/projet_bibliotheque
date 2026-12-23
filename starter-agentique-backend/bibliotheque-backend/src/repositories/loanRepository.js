// Accès SQL aux emprunts et à leurs lignes (Concerne), F5.
//
// Pourquoi raisonner par « ligne » (un exemplaire d'un emprunt) : le schéma
// permet plusieurs exemplaires par emprunt, chacun avec sa propre date de
// retour (décision du 2026-12-15 : création d'un livre à la fois, retour par
// ligne). Pourquoi ::text sur les dates : une colonne DATE convertie en objet
// Date JavaScript serait décalée par le fuseau horaire ; le texte AAAA-MM-JJ
// est exactement la valeur stockée.

import { getPool } from '../db/pool.js';

// Date du jour selon la base : seule horloge commune à toutes les instances de
// l'API, et la même que celle des contraintes et valeurs par défaut.
export async function currentDate(db) {
  const { rows: [row] } = await db.query('SELECT current_date::text AS today');
  return row.today;
}

export async function clientExists(db, clientId) {
  const { rowCount } = await db.query('SELECT 1 FROM client WHERE id_client = $1 FOR KEY SHARE', [clientId]);
  return rowCount === 1;
}

export async function findBookState(db, isbn) {
  const { rows: [row] } = await db.query('SELECT retire FROM livre WHERE isbn = $1', [isbn]);
  return row;
}

// Dernier retour enregistré de l'exemplaire (texte AAAA-MM-JJ, NULL s'il n'a
// jamais été rendu). Pourquoi : un nouveau prêt ne peut pas commencer avant,
// sinon sa période recouvrirait un prêt clôturé (migration 010).
const LAST_RETURN = `(SELECT max(c.date_retour)::text FROM concerne c WHERE c.id_exemplaire = x.id_exemplaire)`;
const OPEN_LOAN = `EXISTS (SELECT 1 FROM concerne c WHERE c.id_exemplaire = x.id_exemplaire AND c.date_retour IS NULL)`;
// Réservation EN COURS de l'exemplaire pour un AUTRE client que $2 (migration
// 007) : la copie lui est promise, elle ne peut pas être prêtée à quelqu'un
// d'autre. Une réservation expirée (7 jours) ne bloque plus rien.
const RESERVED_FOR_OTHER = `EXISTS (SELECT 1 FROM reservation r
   WHERE r.id_exemplaire = x.id_exemplaire AND r.date_fin IS NULL
     AND r.date_expiration > now() AND r.id_client <> $2)`;

// Exemplaire choisi par le bibliothécaire : verrouillé, puis on regarde s'il
// est sorti. Pourquoi verrouiller d'abord : une seconde demande simultanée sur
// la même copie attend ici ; quand elle reprend, la vérification (nouvelle
// requête, donc nouvelle photographie) voit le prêt qui vient d'être validé.
export async function lockCopyOfBook(db, { copyId, isbn, clientId }) {
  const { rows: [row] } = await db.query(
    'SELECT id_exemplaire FROM exemplaire x WHERE id_exemplaire = $1 AND isbn = $2 FOR UPDATE',
    [copyId, isbn],
  );
  if (!row) return undefined;
  const { rows: [state] } = await db.query(
    `SELECT ${OPEN_LOAN} AS on_loan, ${RESERVED_FOR_OTHER} AS reserved_for_other, ${LAST_RETURN} AS last_return
       FROM exemplaire x WHERE id_exemplaire = $1`,
    [copyId, clientId],
  );
  return { onLoan: state.on_loan, reservedForOther: state.reserved_for_other, lastReturn: state.last_return };
}

// Premier exemplaire disponible POUR CE CLIENT, verrouillé : d'abord celui
// qui lui est réservé (liste de souhaits actée), sinon le plus petit numéro
// libre ; jamais une copie réservée pour un autre client, ni une copie rendue
// APRÈS la date d'emprunt $3 (prêt antidaté qui recouvrirait un prêt clôturé).
// Pourquoi SKIP LOCKED : deux prêts simultanés du même livre prennent chacun
// une copie différente au lieu de se bloquer ou de viser la même.
export async function lockFirstAvailableCopy(db, { isbn, clientId, loanDate }) {
  const { rows: [row] } = await db.query(
    `SELECT x.id_exemplaire FROM exemplaire x
      WHERE x.isbn = $1 AND NOT ${OPEN_LOAN} AND NOT ${RESERVED_FOR_OTHER}
        AND NOT EXISTS (SELECT 1 FROM concerne c WHERE c.id_exemplaire = x.id_exemplaire AND c.date_retour > $3)
      ORDER BY EXISTS (SELECT 1 FROM reservation r
                        WHERE r.id_exemplaire = x.id_exemplaire AND r.date_fin IS NULL
                          AND r.date_expiration > now() AND r.id_client = $2) DESC,
               x.numero_exemplaire
      LIMIT 1
      FOR UPDATE SKIP LOCKED`,
    [isbn, clientId, loanDate],
  );
  return row?.id_exemplaire;
}

// Réservation verrouillée, avec son état (demande du 2026-12-18 : remise au
// client d'un livre réservé). Pourquoi FOR UPDATE : deux clics simultanés sur
// « Marquer comme emprunté » passent l'un après l'autre ; le second relit la
// réservation déjà close et est refusé (jamais deux emprunts).
export async function lockReservation(db, reservationId) {
  const { rows: [row] } = await db.query(
    `SELECT id_exemplaire, id_client, (date_fin IS NULL AND date_expiration > now()) AS active
       FROM reservation WHERE id_reservation = $1 FOR UPDATE`,
    [reservationId],
  );
  return row;
}

// Le client emprunte l'exemplaire qui lui était réservé : la réservation est
// close (motif « emprunte »). Sans réservation à son nom, rien ne change.
export async function closeReservationOnLoan(db, { copyId, clientId }) {
  await db.query(
    `UPDATE reservation SET date_fin = now(), motif_fin = 'emprunte'
      WHERE id_exemplaire = $1 AND id_client = $2 AND date_fin IS NULL AND date_expiration > now()`,
    [copyId, clientId],
  );
}

export async function insertLoan(db, { clientId, loanDate, copyId }) {
  const { rows: [loan] } = await db.query(
    'INSERT INTO emprunt (date_emprunt, id_client) VALUES ($1, $2) RETURNING id_emprunt',
    [loanDate, clientId],
  );
  await db.query('INSERT INTO concerne (id_emprunt, id_exemplaire) VALUES ($1, $2)', [loan.id_emprunt, copyId]);
  return loan.id_emprunt;
}

// Ligne à rendre, verrouillée (deux retours simultanés : le second attend puis
// voit la date déjà saisie).
export async function lockLoanLine(db, { loanId, copyId }) {
  const { rows: [row] } = await db.query(
    `SELECT c.date_retour::text AS date_retour, e.date_emprunt::text AS date_emprunt
       FROM concerne c JOIN emprunt e ON e.id_emprunt = c.id_emprunt
      WHERE c.id_emprunt = $1 AND c.id_exemplaire = $2
        FOR UPDATE OF c`,
    [loanId, copyId],
  );
  return row;
}

export async function setReturnDate(db, { loanId, copyId, returnDate }) {
  await db.query('UPDATE concerne SET date_retour = $3 WHERE id_emprunt = $1 AND id_exemplaire = $2', [loanId, copyId, returnDate]);
}

// --- Listes -------------------------------------------------------------------

// $1 : statut (open/closed/null) ; $2 : client (null = tous).
const LINE_FILTER = `
  WHERE ($1::text IS NULL OR ($1 = 'open') = (c.date_retour IS NULL))
    AND ($2::uuid IS NULL OR e.id_client = $2)`;

const LINE_FROM = `
  FROM concerne c
  JOIN emprunt e ON e.id_emprunt = c.id_emprunt
  JOIN exemplaire x ON x.id_exemplaire = c.id_exemplaire
  JOIN livre l ON l.isbn = x.isbn
  JOIN categorie cat ON cat.id_categorie = l.id_categorie
  JOIN client cl ON cl.id_client = e.id_client`;

export async function countLoanLines({ status, clientId }) {
  const { rows: [row] } = await getPool().query(
    `SELECT count(*)::int AS total ${LINE_FROM} ${LINE_FILTER}`,
    [status ?? null, clientId ?? null],
  );
  return row.total;
}

// Les plus récents d'abord ; numéro d'emprunt puis d'exemplaire pour un ordre
// stable entre deux pages.
export async function findLoanLinesPage({ status, clientId, limit, offset, db = getPool() }) {
  const { rows } = await db.query(
    `SELECT e.id_emprunt, e.numero_emprunt, e.date_emprunt::text AS date_emprunt, c.date_retour::text AS date_retour,
            x.id_exemplaire, x.numero_exemplaire, l.isbn, l.titre, cat.libelle AS categorie,
            cl.id_client, cl.nom, cl.prenom
       ${LINE_FROM} ${LINE_FILTER}
      ORDER BY e.date_emprunt DESC, e.numero_emprunt DESC, x.numero_exemplaire
      LIMIT $3 OFFSET $4`,
    [status ?? null, clientId ?? null, limit, offset],
  );
  return rows;
}

export async function findLoanLine(db, { loanId, copyId }) {
  const { rows: [row] } = await db.query(
    `SELECT e.id_emprunt, e.numero_emprunt, e.date_emprunt::text AS date_emprunt, c.date_retour::text AS date_retour,
            x.id_exemplaire, x.numero_exemplaire, l.isbn, l.titre, cat.libelle AS categorie,
            cl.id_client, cl.nom, cl.prenom
       ${LINE_FROM}
      WHERE c.id_emprunt = $1 AND c.id_exemplaire = $2`,
    [loanId, copyId],
  );
  return row;
}
