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
import { parseEmptyBody, parseEmptyQuery } from '../schemas/recommendationSchemas.js';
import { logAction } from '../security/auditLog.js';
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
    // Journal des actions (audit 9.1) : identifiant opaque, jamais le nom,
    // l'e-mail, le numéro national ni le mot de passe provisoire.
    logAction(req, 'client_created', { clientId: created.client.id });
    // Pourquoi no-store : la réponse contient le mot de passe provisoire ;
    // aucun cache (navigateur, proxy) ne doit la conserver.
    res.set('Cache-Control', 'no-store');
    res.status(201).location(`/api/clients/${created.client.id}`).json(created);
  });

  // Réinitialisation du mot de passe au guichet (décision du 2026-12-21).
  // Corps vide : le compte visé est celui de la fiche ; rien d'autre à saisir.
  router.post('/clients/:id/password-reset', librarian, async (req, res) => {
    parseEmptyBody(req.body);
    parseEmptyQuery(req.query);
    const clientId = parseUuidParam(req.params.id);
    const reset = await clients.resetPassword(clientId);
    // Journal : qui a réinitialisé quel compte (identifiants opaques), jamais
    // le mot de passe (masque « temporaryPassword » du journal, en plus).
    logAction(req, 'password_reset', { clientId });
    // Même raison qu'à l'inscription : la réponse contient un mot de passe.
    res.set('Cache-Control', 'no-store');
    res.json(reset);
  });

  router.put('/clients/:id', librarian, async (req, res) => {
    const input = parseClientUpdate(req.body);
    const updated = await clients.update(parseUuidParam(req.params.id), input);
    logAction(req, 'client_updated', { clientId: updated.id });
    res.json(updated);
  });

  // --- Emprunts (bibliothécaire) --------------------------------------------

  router.get('/loans', librarian, async (req, res) => {
    res.json(await listLoans(parseLoanListQuery(req.query)));
  });

  router.post('/loans', librarian, async (req, res) => {
    const line = await createLoan(parseLoanCreate(req.body));
    logAction(req, 'loan_created', { loanId: line.loanId, copyId: line.copyId, clientId: line.client.id });
    res.status(201).json(line);
  });

  router.patch('/loans/:id/copies/:copyId/return', librarian, async (req, res) => {
    const { returnDate } = parseLoanReturn(req.body);
    const line = await returnLoanLine({
      loanId: parseUuidParam(req.params.id),
      copyId: parseUuidParam(req.params.copyId),
      returnDate,
    });
    logAction(req, 'loan_returned', { loanId: line.loanId, copyId: line.copyId });
    res.json(line);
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
