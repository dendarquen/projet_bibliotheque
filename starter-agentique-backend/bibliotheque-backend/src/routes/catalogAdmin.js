// Routes de gestion du catalogue (F3) : livres, auteurs, catégories, exemplaires.
//
// Comment : montées APRÈS requireAuth (session obligatoire), et chaque route
// exige en plus le rôle bibliothécaire. Un client reçoit 403, un visiteur 401
// (AB2). Les entrées passent par les schémas zod stricts avant le service.
// Pourquoi requireRole sur chaque route plutôt qu'un router.use() global : ce
// routeur est monté sur /api ; un router.use() s'appliquerait aussi aux routes
// montées ensuite (emprunts du client…), qui seraient alors refusées aux clients.
// Pourquoi un identifiant mal formé reçoit 404 : le parse renvoie null, et le
// service répond « introuvable » sans interroger la base avec une valeur invalide.

import { Router } from 'express';
import { requireRole } from '../middlewares/requireAuth.js';
import {
  parseAuthor,
  parseBookCreate,
  parseBookUpdate,
  parseCategory,
  parseCopy,
  parseIsbnParam,
  parseSmallIntParam,
  parseUuidParam,
} from '../schemas/catalogSchemas.js';
import { parseBookDetailQuery, parseBookSearchQuery } from '../schemas/catalogQuery.js';
import { logAction } from '../security/auditLog.js';
import * as admin from '../services/catalogAdminService.js';
import { getBook, listCopies, searchBooks } from '../services/catalogService.js';

const librarian = requireRole('bibliothecaire');

export const catalogAdminRouter = Router();

// Variantes bibliothécaire des lectures : livres retirés inclus.
catalogAdminRouter.get('/books', librarian, async (req, res) => {
  res.json(await searchBooks(parseBookSearchQuery(req.query, { librarian: true })));
});

catalogAdminRouter.get('/books/:isbn', librarian, async (req, res) => {
  const { includeRetired = false } = parseBookDetailQuery(req.query);
  res.json(await getBook(parseIsbnParam(req.params.isbn), { includeRetired }));
});

// --- Livres ------------------------------------------------------------------

catalogAdminRouter.post('/books', librarian, async (req, res) => {
  const book = await admin.createBook(parseBookCreate(req.body));
  // Journal des actions (audit 9.1) : identifiants seulement, jamais le titre.
  logAction(req, 'book_created', { isbn: book.isbn });
  res.status(201).location(`/api/books/${book.isbn}`).json(book);
});

catalogAdminRouter.put('/books/:isbn', librarian, async (req, res) => {
  // Corps validé AVANT la recherche du livre : une entrée invalide reçoit 400
  // quel que soit l'ISBN, sans requête inutile à la base.
  const book = parseBookUpdate(req.body);
  const edited = await admin.editBook(parseIsbnParam(req.params.isbn), book);
  logAction(req, 'book_updated', { isbn: edited.isbn, retired: edited.retired });
  res.json(edited);
});

catalogAdminRouter.delete('/books/:isbn', librarian, async (req, res) => {
  const isbn = parseIsbnParam(req.params.isbn);
  await admin.removeBook(isbn);
  logAction(req, 'book_deleted', { isbn });
  res.status(204).end();
});

// --- Exemplaires -------------------------------------------------------------

catalogAdminRouter.get('/books/:isbn/copies', librarian, async (req, res) => {
  res.json(await listCopies(parseIsbnParam(req.params.isbn)));
});

catalogAdminRouter.post('/books/:isbn/copies', librarian, async (req, res) => {
  const copy = parseCopy(req.body);
  const created = await admin.addCopy(parseIsbnParam(req.params.isbn), copy);
  logAction(req, 'copy_created', { copyId: created.id });
  res.status(201).json(created);
});

catalogAdminRouter.put('/copies/:id', librarian, async (req, res) => {
  const copy = parseCopy(req.body);
  const edited = await admin.editCopy(parseUuidParam(req.params.id), copy);
  logAction(req, 'copy_updated', { copyId: edited.id });
  res.json(edited);
});

catalogAdminRouter.delete('/copies/:id', librarian, async (req, res) => {
  const copyId = parseUuidParam(req.params.id);
  await admin.removeCopy(copyId);
  logAction(req, 'copy_deleted', { copyId });
  res.status(204).end();
});

// --- Catégories --------------------------------------------------------------

catalogAdminRouter.post('/categories', librarian, async (req, res) => {
  const created = await admin.createCategory(parseCategory(req.body));
  logAction(req, 'category_created', { categoryId: created.id });
  res.status(201).json(created);
});

catalogAdminRouter.put('/categories/:id', librarian, async (req, res) => {
  const category = parseCategory(req.body);
  const renamed = await admin.renameCategory(parseSmallIntParam(req.params.id), category);
  logAction(req, 'category_updated', { categoryId: renamed.id });
  res.json(renamed);
});

// --- Auteurs -----------------------------------------------------------------

catalogAdminRouter.post('/authors', librarian, async (req, res) => {
  const created = await admin.createAuthor(parseAuthor(req.body));
  logAction(req, 'author_created', { authorId: created.id });
  res.status(201).json(created);
});

catalogAdminRouter.put('/authors/:id', librarian, async (req, res) => {
  const author = parseAuthor(req.body);
  const edited = await admin.editAuthor(parseUuidParam(req.params.id), author);
  logAction(req, 'author_updated', { authorId: edited.id });
  res.json(edited);
});

catalogAdminRouter.delete('/authors/:id', librarian, async (req, res) => {
  const authorId = parseUuidParam(req.params.id);
  await admin.removeAuthor(authorId);
  logAction(req, 'author_deleted', { authorId });
  res.status(204).end();
});
