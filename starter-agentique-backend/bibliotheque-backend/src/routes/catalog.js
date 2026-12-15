// Routes de consultation du catalogue : PUBLIQUES (sans session).
//
// Pourquoi publiques : décision du 2026-12-15, inscrite au contrat d'API ;
// le catalogue ne contient aucune donnée personnelle. Seules les lectures sont
// ici : les routes de modification (jalon 4) seront protégées par
// requireRole('bibliothecaire').
// Express 5 transmet automatiquement au gestionnaire d'erreurs toute promesse
// rejetée par un handler async : pas de try/catch répété dans chaque route.

import { Router } from 'express';
import { parseBookSearchQuery } from '../schemas/catalogQuery.js';
import { listCategories, searchBooks } from '../services/catalogService.js';

export const catalogRouter = Router();

catalogRouter.get('/categories', async (req, res) => {
  res.json(await listCategories());
});

catalogRouter.get('/books', async (req, res) => {
  res.json(await searchBooks(parseBookSearchQuery(req.query)));
});
