// Routes de consultation du catalogue : PUBLIQUES (sans session).
//
// Pourquoi publiques : décision du 2026-12-15, inscrite au contrat d'API ;
// le catalogue ne contient aucune donnée personnelle. Seules les lectures sont
// ici ; la gestion est dans catalogAdmin.js, derrière requireAuth.
// Express 5 transmet automatiquement au gestionnaire d'erreurs toute promesse
// rejetée par un handler async : pas de try/catch répété dans chaque route.

import { Router } from 'express';
import { parseIsbnParam, parseUuidParam } from '../schemas/catalogSchemas.js';
import { parseAuthorSearchQuery, parseBookDetailQuery, parseBookSearchQuery, parseNoQuery } from '../schemas/catalogQuery.js';
import { getAuthor, getBook, listCategories, searchAuthors, searchBooks } from '../services/catalogService.js';

export const catalogRouter = Router();

// Une requête qui demande les livres retirés est la variante bibliothécaire :
// on la laisse passer à la suite de la chaîne, donc à requireAuth puis à la
// route protégée de catalogAdmin.js. Pourquoi ce relais plutôt qu'un contrôle
// ici : la vérification de session et de rôle reste à un seul endroit, et un
// visiteur reçoit le même 401 que pour toute autre route protégée.
function deferLibrarianVariant(req, res, next) {
  return Object.hasOwn(req.query, 'includeRetired') ? next('route') : next();
}

catalogRouter.get('/categories', async (req, res) => {
  res.json(await listCategories());
});

catalogRouter.get('/books', deferLibrarianVariant, async (req, res) => {
  res.json(await searchBooks(parseBookSearchQuery(req.query)));
});

catalogRouter.get('/books/:isbn', deferLibrarianVariant, async (req, res) => {
  parseBookDetailQuery(req.query);
  res.json(await getBook(parseIsbnParam(req.params.isbn)));
});

catalogRouter.get('/authors', async (req, res) => {
  res.json(await searchAuthors(parseAuthorSearchQuery(req.query)));
});

// Fiche publique d'un auteur. Identifiant mal formé → 404 (parseUuidParam
// renvoie null), sans atteindre la base ; tout paramètre de requête → 400.
catalogRouter.get('/authors/:id', async (req, res) => {
  parseNoQuery(req.query);
  res.json(await getAuthor(parseUuidParam(req.params.id)));
});
