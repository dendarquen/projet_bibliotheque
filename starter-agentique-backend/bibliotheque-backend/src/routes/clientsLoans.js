// Routes des clients (F4) et des emprunts (F5).
//
// Comment : montées APRÈS requireAuth ; chaque route exige en plus un rôle.
// Bibliothécaire : fiches clients, tous les emprunts, prêts et retours.
// Client : sa fiche (/api/me) et ses emprunts (/api/me/loans), identifiés
// UNIQUEMENT par la session, jamais par un paramètre (AB1, AB4).
// Pourquoi requireRole sur chaque route (pas de router.use) : voir catalogAdmin.js.

import { Router } from 'express';
import { requireRole } from '../middlewares/requireAuth.js';
import {
  parseClientCreate,
  parseClientSearchQuery,
  parseClientUpdate,
  parseLoanCreate,
  parseLoanListQuery,
  parseLoanReturn,
  parseMyLoansQuery,
} from '../schemas/clientSchemas.js';
import { parseUuidParam } from '../schemas/catalogSchemas.js';
import { createClientService } from '../services/clientService.js';
import { createLoan, listLoans, listMyLoans, returnLoanLine } from '../services/loanService.js';

const librarian = requireRole('bibliothecaire');
const client = requireRole('client');

export function clientsLoansRouter({ fieldCrypto }) {
  const clients = createClientService({ fieldCrypto });
  const router = Router();

  // --- Clients (bibliothécaire) ---------------------------------------------

  router.get('/clients', librarian, async (req, res) => {
    res.json(await clients.list(parseClientSearchQuery(req.query)));
  });

  router.get('/clients/:id', librarian, async (req, res) => {
    res.json(await clients.get(parseUuidParam(req.params.id)));
  });

  router.post('/clients', librarian, async (req, res) => {
    const created = await clients.create(parseClientCreate(req.body));
    // Pourquoi no-store : la réponse contient le mot de passe provisoire ;
    // aucun cache (navigateur, proxy) ne doit la conserver.
    res.set('Cache-Control', 'no-store');
    res.status(201).location(`/api/clients/${created.client.id}`).json(created);
  });

  router.put('/clients/:id', librarian, async (req, res) => {
    const input = parseClientUpdate(req.body);
    res.json(await clients.update(parseUuidParam(req.params.id), input));
  });

  // --- Emprunts (bibliothécaire) --------------------------------------------

  router.get('/loans', librarian, async (req, res) => {
    res.json(await listLoans(parseLoanListQuery(req.query)));
  });

  router.post('/loans', librarian, async (req, res) => {
    res.status(201).json(await createLoan(parseLoanCreate(req.body)));
  });

  router.patch('/loans/:id/copies/:copyId/return', librarian, async (req, res) => {
    const { returnDate } = parseLoanReturn(req.body);
    res.json(await returnLoanLine({
      loanId: parseUuidParam(req.params.id),
      copyId: parseUuidParam(req.params.copyId),
      returnDate,
    }));
  });

  // --- Espace du client connecté --------------------------------------------

  router.get('/me', client, async (req, res) => {
    res.json(await clients.get(req.account.id_client));
  });

  router.get('/me/loans', client, async (req, res) => {
    res.json(await listMyLoans(req.account.id_client, parseMyLoansQuery(req.query)));
  });

  return router;
}
