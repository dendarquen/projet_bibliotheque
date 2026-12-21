// Routes des listes de souhaits (demande du 2026-12-18).
//
// Comment : montées APRÈS requireAuth (refus par défaut sans session) ; le
// rôle est vérifié sur chaque route, AVANT la validation, pour qu'un mauvais
// rôle reçoive 403 quel que soit le contenu de sa requête.
//   - /me/wishlists : rôle client ; le client est identifié par la session
//     (req.account.id_client), jamais par la requête (AB1, AB4) ;
//   - /wishlists : rôle bibliothécaire ; toutes les listes, ordonnées par date ;
//     /wishlists/:id/process les acte dans leur ordre d'arrivée ;
//   - /reservations : rôle bibliothécaire ; réservations en cours, annulation,
//     remise au client (la réservation devient un emprunt officiel).

import { Router } from 'express';
import { requireRole } from '../middlewares/requireAuth.js';
import { parseEmptyBody, parseEmptyQuery } from '../schemas/recommendationSchemas.js';
import {
  parseAllWishlistsQuery,
  parseIdParam,
  parseMyWishlistsQuery,
  parseReservationsQuery,
  parseWishlistCreate,
} from '../schemas/wishlistSchemas.js';
import {
  activeReservations,
  allWishlists,
  cancelReservation,
  createWishlist,
  myWishlists,
  processWishlist,
} from '../services/wishlistService.js';
import { borrowReservation } from '../services/loanService.js';
import { logAction } from '../security/auditLog.js';

const client = requireRole('client');
const librarian = requireRole('bibliothecaire');

export const wishlistsRouter = Router();

wishlistsRouter.post('/me/wishlists', client, async (req, res) => {
  // Pourquoi refuser aussi les paramètres d'URL : ?clientId=… ne doit pas
  // pouvoir passer par là non plus.
  parseEmptyQuery(req.query);
  const body = parseWishlistCreate(req.body);
  res.status(201).json(await createWishlist(req.account.id_client, body, { log: req.log }));
});

wishlistsRouter.get('/me/wishlists', client, async (req, res) => {
  res.json(await myWishlists(req.account.id_client, parseMyWishlistsQuery(req.query)));
});

wishlistsRouter.get('/wishlists', librarian, async (req, res) => {
  res.json(await allWishlists(parseAllWishlistsQuery(req.query)));
});

// Acter une liste : corps vide ; tout se décide côté serveur (ordre d'arrivée,
// exemplaires libres). Le compte du bibliothécaire vient de la session.
wishlistsRouter.post('/wishlists/:id/process', librarian, async (req, res) => {
  parseEmptyBody(req.body);
  parseEmptyQuery(req.query);
  res.json(await processWishlist(parseIdParam(req.params.id), req.account.id_compte, { log: req.log }));
});

wishlistsRouter.get('/reservations', librarian, async (req, res) => {
  res.json(await activeReservations(parseReservationsQuery(req.query)));
});

wishlistsRouter.post('/reservations/:id/cancel', librarian, async (req, res) => {
  parseEmptyBody(req.body);
  parseEmptyQuery(req.query);
  await cancelReservation(parseIdParam(req.params.id), { log: req.log, accountId: req.account.id_compte });
  res.status(204).end();
});

// Remise au client : corps vide ; client, exemplaire et date (aujourd'hui,
// horloge de la base) sont décidés par le serveur → 201 + ligne d'emprunt.
wishlistsRouter.post('/reservations/:id/borrow', librarian, async (req, res) => {
  parseEmptyBody(req.body);
  parseEmptyQuery(req.query);
  const line = await borrowReservation(parseIdParam(req.params.id));
  // Journal des actions (audit 9.1) : qui (compte) et l'emprunt créé, sans
  // livre ni client.
  logAction(req, 'reservation_borrowed', { loanId: line.loanId });
  res.status(201).json(line);
});
