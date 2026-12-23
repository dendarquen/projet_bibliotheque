// Règles des emprunts et retours (F5).
//
// Comment : chaque prêt ou retour s'exécute dans une transaction qui verrouille
// l'exemplaire (ou la ligne) concerné. L'index unique partiel
// « un prêt en cours par exemplaire » (migration 001) reste le dernier rempart :
// s'il est violé par deux demandes simultanées, la seconde reçoit 409.
// Pourquoi la date du jour vient de la base : toutes les instances de l'API
// partagent alors la même horloge, celle qu'utilisent aussi les contraintes.

import { isPgError, PG_UNIQUE_VIOLATION } from '../db/dbErrors.js';
import { withTransaction } from '../db/pool.js';
import { AppError } from '../errors.js';
import {
  clientExists,
  closeReservationOnLoan,
  countLoanLines,
  currentDate,
  findBookState,
  findLoanLine,
  findLoanLinesPage,
  insertLoan,
  lockCopyOfBook,
  lockFirstAvailableCopy,
  lockLoanLine,
  lockReservation,
  setReturnDate,
} from '../repositories/loanRepository.js';

const PG_CHECK_VIOLATION = '23514';
const invalid = (fields) => new AppError(400, 'VALIDATION_ERROR', 'Données invalides.', fields);
const conflict = (message) => new AppError(409, 'CONFLICT', message);
// Pourquoi « pour ce client » : un exemplaire réservé à un autre client
// (liste de souhaits actée) ne compte pas comme disponible.
const NO_COPY = "Aucun exemplaire de ce livre n'est disponible pour ce client.";

// Ligne d'emprunt au format du contrat (vue bibliothécaire).
function toLine(row) {
  return {
    loanId: row.id_emprunt,
    number: row.numero_emprunt,
    client: { id: row.id_client, lastName: row.nom, firstName: row.prenom },
    isbn: row.isbn,
    title: row.titre,
    copyId: row.id_exemplaire,
    copyNumber: row.numero_exemplaire,
    loanDate: row.date_emprunt,
    returnDate: row.date_retour,
  };
}

// Vue du client (contrat : /api/me/loans) : ni identité ni identifiant
// d'exemplaire, seulement ce qui le concerne.
function toMyLoan(row) {
  return {
    id: row.id_emprunt,
    isbn: row.isbn,
    copyNumber: row.numero_exemplaire,
    title: row.titre,
    category: row.categorie,
    loanDate: row.date_emprunt,
    returnDate: row.date_retour,
  };
}

async function page({ status, clientId, page: pageNumber, pageSize }, mapper) {
  const [total, rows] = await Promise.all([
    countLoanLines({ status, clientId }),
    findLoanLinesPage({ status, clientId, limit: pageSize, offset: (pageNumber - 1) * pageSize }),
  ]);
  return { items: rows.map(mapper), page: pageNumber, pageSize, total };
}

export function listLoans(criteria) {
  return page(criteria, toLine);
}

// `clientId` vient TOUJOURS de la session (route /api/me/loans), jamais de la
// requête : un client ne peut lire que ses propres emprunts (AB1).
export function listMyLoans(clientId, criteria) {
  return page({ ...criteria, clientId }, toMyLoan);
}

export async function createLoan({ isbn, clientId, loanDate, copyId }) {
  try {
    const line = await withTransaction(async (db) => {
      if (loanDate > (await currentDate(db))) throw invalid({ loanDate: "La date d'emprunt ne peut pas être dans le futur." });
      const fields = {};
      if (!(await clientExists(db, clientId))) fields.clientId = 'Client inconnu.';
      const book = await findBookState(db, isbn);
      if (!book) fields.isbn = 'Livre inconnu.';
      if (Object.keys(fields).length > 0) throw invalid(fields);
      if (book.retire) throw conflict("Ce livre est retiré du catalogue : il ne peut plus être emprunté.");

      let chosenCopyId = copyId;
      if (copyId) {
        const copy = await lockCopyOfBook(db, { copyId, isbn, clientId });
        if (!copy) throw invalid({ copyId: "Cet exemplaire n'appartient pas à ce livre." });
        if (copy.onLoan) throw conflict('Cet exemplaire est déjà emprunté.');
        if (copy.reservedForOther) throw conflict('Cet exemplaire est réservé pour un autre client.');
        // Prêt antidaté : sa période (de loanDate à aujourd'hui) recouvrirait
        // un prêt déjà rendu. Le même jour reste permis (rendu puis reprêté).
        // Comparaison de textes AAAA-MM-JJ : l'ordre alphabétique est celui des dates.
        if (copy.lastReturn && loanDate < copy.lastReturn) {
          throw conflict(`Cet exemplaire a été rendu le ${copy.lastReturn} : la date d'emprunt ne peut pas être antérieure.`);
        }
      } else {
        chosenCopyId = await lockFirstAvailableCopy(db, { isbn, clientId, loanDate });
        if (!chosenCopyId) throw conflict(NO_COPY);
      }
      const loanId = await insertLoan(db, { clientId, loanDate, copyId: chosenCopyId });
      await closeReservationOnLoan(db, { copyId: chosenCopyId, clientId });
      return findLoanLine(db, { loanId, copyId: chosenCopyId });
    });
    return toLine(line);
  } catch (error) {
    // Deux prêts simultanés du même exemplaire (index unique), livre retiré
    // entre-temps (trigger concerne_verifier) ou période recouvrant un prêt
    // enregistré entre-temps (migration 010) : refus propre, pas de 500.
    if (isPgError(error, PG_UNIQUE_VIOLATION)) throw conflict('Cet exemplaire est déjà emprunté.');
    if (isPgError(error, PG_CHECK_VIOLATION)) throw conflict('Cet emprunt est impossible pour ce livre.');
    throw error;
  }
}

// Remise au client d'un livre réservé (liste de souhaits actée) : la
// réservation devient un emprunt officiel (décisions du 2026-12-18 : livre par
// livre, à la date du jour du serveur). Client et exemplaire sont ceux de la
// réservation : rien n'est saisi, rien ne peut être détourné vers un autre
// client. Emprunt créé et réservation close dans la même transaction.
export async function borrowReservation(reservationId) {
  // Identifiant mal formé : même réponse qu'un identifiant inconnu.
  if (!reservationId) throw new AppError(404, 'NOT_FOUND', 'Réservation introuvable.');
  try {
    const line = await withTransaction(async (db) => {
      const reservation = await lockReservation(db, reservationId);
      if (!reservation) throw new AppError(404, 'NOT_FOUND', 'Réservation introuvable.');
      if (!reservation.active) {
        throw conflict("Cette réservation n'est plus en cours (déjà empruntée, annulée ou expirée).");
      }
      const { id_exemplaire: copyId, id_client: clientId } = reservation;
      const loanId = await insertLoan(db, { clientId, loanDate: await currentDate(db), copyId });
      await closeReservationOnLoan(db, { copyId, clientId });
      return findLoanLine(db, { loanId, copyId });
    });
    return toLine(line);
  } catch (error) {
    // Livre retiré depuis la réservation (déclencheur concerne_verifier) ou
    // exemplaire sorti entre-temps (index unique) : rien n'a été enregistré.
    if (isPgError(error, PG_CHECK_VIOLATION)) {
      throw conflict('Ce livre a été retiré du catalogue : il ne peut plus être emprunté. Annulez la réservation.');
    }
    if (isPgError(error, PG_UNIQUE_VIOLATION)) throw conflict('Cet exemplaire est déjà emprunté.');
    throw error;
  }
}

export async function returnLoanLine({ loanId, copyId, returnDate }) {
  const line = await withTransaction(async (db) => {
    const current = loanId && copyId ? await lockLoanLine(db, { loanId, copyId }) : undefined;
    if (!current) throw new AppError(404, 'NOT_FOUND', 'Emprunt introuvable.');
    if (current.date_retour) throw conflict('Cet exemplaire a déjà été rendu.');
    if (returnDate > (await currentDate(db))) throw invalid({ returnDate: 'La date de retour ne peut pas être dans le futur.' });
    // Comparaison de textes AAAA-MM-JJ : l'ordre alphabétique est l'ordre des dates.
    if (returnDate < current.date_emprunt) {
      throw invalid({ returnDate: "La date de retour ne peut pas précéder la date d'emprunt." });
    }
    await setReturnDate(db, { loanId, copyId, returnDate });
    return findLoanLine(db, { loanId, copyId });
  });
  return toLine(line);
}
