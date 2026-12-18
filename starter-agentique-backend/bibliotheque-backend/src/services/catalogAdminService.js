// Règles de gestion du catalogue (F3), réservées au bibliothécaire.
//
// Comment : chaque opération s'exécute dans une transaction ; on vérifie
// d'abord (existence, doublon, références) pour renvoyer un message précis,
// puis on écrit. Les contraintes de la base restent le dernier rempart contre
// deux requêtes simultanées : leur erreur est traduite en 409, jamais en 500.
// Pourquoi les droits ne sont PAS vérifiés ici : la route applique
// requireRole('bibliothecaire') avant d'appeler le service (AB2).

import { isPgError, PG_FOREIGN_KEY_VIOLATION, PG_RESTRICT_VIOLATION, PG_UNIQUE_VIOLATION } from '../db/dbErrors.js';
import { withTransaction } from '../db/pool.js';
import { isbnEquivalents } from '../domain/isbn.js';
import { AppError } from '../errors.js';
import {
  authorHasBooks,
  bookIsReferenced,
  categoryExists,
  copyHasLoans,
  deleteAuthor,
  deleteBook,
  deleteCopy,
  findCategoryIdByName,
  findCopy,
  findExistingAuthorIds,
  findExistingIsbns,
  insertAuthor,
  insertBook,
  insertCategory,
  insertCopy,
  lockAuthor,
  lockBook,
  lockCopy,
  replaceBookAuthors,
  updateAuthor,
  updateBook,
  updateCategory,
  updateCopy,
} from '../repositories/catalogAdminRepository.js';
import { findBookByIsbn } from '../repositories/catalogRepository.js';
import { bookNotFound, toAuthorWithStyle, toBookDetail, toCategory, toCopy } from './catalogService.js';

const conflict = (message) => new AppError(409, 'CONFLICT', message);
const notFound = (message) => new AppError(404, 'NOT_FOUND', message);
const invalid = (fields) => new AppError(400, 'VALIDATION_ERROR', 'Données invalides.', fields);

// Traduit une violation de contrainte survenue malgré les vérifications
// (course entre deux requêtes) ; toute autre erreur reste inattendue (500).
function translateConstraintError(error, message) {
  // 23001 : suppression simultanée à un premier emprunt (RESTRICT, PostgreSQL ≥ 18).
  if (isPgError(error, PG_UNIQUE_VIOLATION) || isPgError(error, PG_FOREIGN_KEY_VIOLATION)
    || isPgError(error, PG_RESTRICT_VIOLATION)) {
    throw conflict(message);
  }
  throw error;
}

// --- Catégories --------------------------------------------------------------

const DUPLICATE_CATEGORY = 'Une catégorie porte déjà ce nom.';

export async function createCategory({ name }) {
  try {
    return await withTransaction(async (db) => {
      if (await findCategoryIdByName(db, name)) throw conflict(DUPLICATE_CATEGORY);
      return toCategory(await insertCategory(db, name));
    });
  } catch (error) {
    return translateConstraintError(error, DUPLICATE_CATEGORY);
  }
}

export async function renameCategory(categoryId, { name }) {
  try {
    return await withTransaction(async (db) => {
      const existingId = await findCategoryIdByName(db, name);
      // Changer seulement la casse de son propre nom reste permis.
      if (existingId && existingId !== categoryId) throw conflict(DUPLICATE_CATEGORY);
      const row = categoryId ? await updateCategory(db, categoryId, name) : undefined;
      if (!row) throw notFound('Catégorie introuvable.');
      return toCategory(row);
    });
  } catch (error) {
    return translateConstraintError(error, DUPLICATE_CATEGORY);
  }
}

// --- Auteurs -----------------------------------------------------------------

export async function createAuthor(author) {
  return withTransaction(async (db) => toAuthorWithStyle(await insertAuthor(db, author)));
}

export async function editAuthor(authorId, author) {
  return withTransaction(async (db) => {
    const row = authorId ? await updateAuthor(db, authorId, author) : undefined;
    if (!row) throw notFound('Auteur introuvable.');
    return toAuthorWithStyle(row);
  });
}

// Pourquoi refuser au lieu de laisser faire la base : le lien ecrit est en
// CASCADE ; supprimer l'auteur effacerait silencieusement son nom de tous ses
// livres. Le bibliothécaire doit d'abord modifier ces livres.
export async function removeAuthor(authorId) {
  return withTransaction(async (db) => {
    if (!authorId || !(await lockAuthor(db, authorId))) throw notFound('Auteur introuvable.');
    if (await authorHasBooks(db, authorId)) {
      throw conflict("Cet auteur est lié à des livres : retirez-le d'abord de ces livres.");
    }
    await deleteAuthor(db, authorId);
  });
}

// --- Livres ------------------------------------------------------------------

// Vérifie catégorie et auteurs ; renvoie les erreurs par champ, comme zod.
async function checkBookReferences(db, { categoryId, authorIds }) {
  const fields = {};
  if (!(await categoryExists(db, categoryId))) fields.categoryId = 'Catégorie inconnue.';
  const existing = await findExistingAuthorIds(db, authorIds);
  if (existing.length !== authorIds.length) fields.authorIds = 'Auteur inconnu.';
  if (Object.keys(fields).length > 0) throw invalid(fields);
}

const DUPLICATE_BOOK = 'Ce livre existe déjà dans le catalogue (même ISBN, en 10 ou 13 chiffres).';

// Crée le livre et ses copyCount premiers exemplaires (numéros 1 à N).
// Pourquoi dans la même transaction : en cas d'erreur (doublon, auteur
// inconnu…), ni le livre ni une partie de ses exemplaires ne restent en base.
export async function createBook({ isbn, title, categoryId, authorIds, summary, copyCount, publisher }) {
  try {
    return await withTransaction(async (db) => {
      if ((await findExistingIsbns(db, isbnEquivalents(isbn))).length > 0) throw conflict(DUPLICATE_BOOK);
      await checkBookReferences(db, { categoryId, authorIds });
      await insertBook(db, { isbn, title, categoryId, summary });
      await replaceBookAuthors(db, isbn, authorIds);
      for (let copyNumber = 1; copyNumber <= copyCount; copyNumber += 1) {
        await insertCopy(db, isbn, { copyNumber, publisher });
      }
      return toBookDetail(await findBookByIsbn(isbn, db), { librarian: true });
    });
  } catch (error) {
    return translateConstraintError(error, DUPLICATE_BOOK);
  }
}

// PUT : remplace titre, catégorie, auteurs et état « retiré » (et le résumé
// s'il est fourni).
// Pourquoi autoriser le retrait d'un livre dont des copies sont sorties : les
// retours restent possibles (trigger concerne_verifier) ; seul un NOUVEL
// emprunt est refusé. Remettre en service (retired: false) est aussi permis.
export async function editBook(isbn, book) {
  return withTransaction(async (db) => {
    if (!isbn || !(await lockBook(db, isbn))) throw bookNotFound();
    await checkBookReferences(db, book);
    await updateBook(db, isbn, book);
    await replaceBookAuthors(db, isbn, book.authorIds);
    return toBookDetail(await findBookByIsbn(isbn, db), { librarian: true });
  });
}

// Suppression physique, réservée aux livres jamais empruntés, suggérés ni
// souhaités (décisions du 2026-12-15 et du 2026-12-18) : sinon 409 et RIEN
// n'est modifié ; le
// bibliothécaire retire alors le livre explicitement (PUT retired: true).
// Pourquoi : l'historique des emprunts, des suggestions et des listes de
// souhaits doit être conservé,
// et une réponse d'erreur ne doit jamais cacher une modification.
const BOOK_REFERENCED = 'Ce livre a déjà été emprunté, suggéré ou souhaité : il ne peut pas être supprimé. Retirez-le du catalogue.';

export async function removeBook(isbn) {
  try {
    await withTransaction(async (db) => {
      if (!isbn || !(await lockBook(db, isbn))) throw bookNotFound();
      if (await bookIsReferenced(db, isbn)) throw conflict(BOOK_REFERENCED);
      await deleteBook(db, isbn);
    });
  } catch (error) {
    translateConstraintError(error, BOOK_REFERENCED);
  }
}

// --- Exemplaires -------------------------------------------------------------

const DUPLICATE_COPY = "Ce numéro d'exemplaire existe déjà pour ce livre.";

// Pourquoi refuser une copie pour un livre retiré : elle ne pourrait jamais
// être empruntée ; il faut d'abord remettre le livre en service.
export async function addCopy(isbn, copy) {
  try {
    return await withTransaction(async (db) => {
      const book = isbn ? await lockBook(db, isbn) : undefined;
      if (!book) throw bookNotFound();
      if (book.retire) throw conflict("Ce livre est retiré du catalogue : remettez-le en service avant d'ajouter un exemplaire.");
      const copyId = await insertCopy(db, isbn, copy);
      return toCopy(await findCopy(db, copyId));
    });
  } catch (error) {
    return translateConstraintError(error, DUPLICATE_COPY);
  }
}

export async function editCopy(copyId, copy) {
  try {
    return await withTransaction(async (db) => {
      if (!copyId || !(await lockCopy(db, copyId))) throw notFound('Exemplaire introuvable.');
      await updateCopy(db, copyId, copy);
      return toCopy(await findCopy(db, copyId));
    });
  } catch (error) {
    return translateConstraintError(error, DUPLICATE_COPY);
  }
}

// Le schéma ne prévoit pas de « retrait » d'exemplaire : une copie déjà
// empruntée est conservée pour l'historique (409) ; seule une copie jamais
// prêtée (saisie par erreur) peut être supprimée.
const COPY_LOANED = 'Cet exemplaire a déjà été emprunté ou réservé : il ne peut pas être supprimé.';

export async function removeCopy(copyId) {
  try {
    await withTransaction(async (db) => {
      if (!copyId || !(await lockCopy(db, copyId))) throw notFound('Exemplaire introuvable.');
      if (await copyHasLoans(db, copyId)) throw conflict(COPY_LOANED);
      await deleteCopy(db, copyId);
    });
  } catch (error) {
    translateConstraintError(error, COPY_LOANED);
  }
}
