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
  res.status(201).location(`/api/books/${book.isbn}`).json(book);
});

catalogAdminRouter.put('/books/:isbn', librarian, async (req, res) => {
  // Corps validé AVANT la recherche du livre : une entrée invalide reçoit 400
  // quel que soit l'ISBN, sans requête inutile à la base.
  const book = parseBookUpdate(req.body);
  res.json(await admin.editBook(parseIsbnParam(req.params.isbn), book));
});

catalogAdminRouter.delete('/books/:isbn', librarian, async (req, res) => {
  await admin.removeBook(parseIsbnParam(req.params.isbn));
  res.status(204).end();
});

// --- Exemplaires -------------------------------------------------------------

catalogAdminRouter.get('/books/:isbn/copies', librarian, async (req, res) => {
  res.json(await listCopies(parseIsbnParam(req.params.isbn)));
});

catalogAdminRouter.post('/books/:isbn/copies', librarian, async (req, res) => {
  const copy = parseCopy(req.body);
  res.status(201).json(await admin.addCopy(parseIsbnParam(req.params.isbn), copy));
});

catalogAdminRouter.put('/copies/:id', librarian, async (req, res) => {
  const copy = parseCopy(req.body);
  res.json(await admin.editCopy(parseUuidParam(req.params.id), copy));
});

catalogAdminRouter.delete('/copies/:id', librarian, async (req, res) => {
  await admin.removeCopy(parseUuidParam(req.params.id));
  res.status(204).end();
});

// --- Catégories --------------------------------------------------------------

catalogAdminRouter.post('/categories', librarian, async (req, res) => {
  res.status(201).json(await admin.createCategory(parseCategory(req.body)));
});

catalogAdminRouter.put('/categories/:id', librarian, async (req, res) => {
  const category = parseCategory(req.body);
  res.json(await admin.renameCategory(parseSmallIntParam(req.params.id), category));
});

// --- Auteurs -----------------------------------------------------------------

catalogAdminRouter.post('/authors', librarian, async (req, res) => {
  res.status(201).json(await admin.createAuthor(parseAuthor(req.body)));
});

catalogAdminRouter.put('/authors/:id', librarian, async (req, res) => {
  const author = parseAuthor(req.body);
  res.json(await admin.editAuthor(parseUuidParam(req.params.id), author));
});

catalogAdminRouter.delete('/authors/:id', librarian, async (req, res) => {
  await admin.removeAuthor(parseUuidParam(req.params.id));
  res.status(204).end();
});
