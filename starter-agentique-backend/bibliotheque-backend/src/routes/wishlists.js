// Routes des listes de souhaits (demande du 2026-12-18).
//
// Comment : montées APRÈS requireAuth (refus par défaut sans session) ; le
// rôle est vérifié sur chaque route, AVANT la validation, pour qu'un mauvais
// rôle reçoive 403 quel que soit le contenu de sa requête.
//   - /me/wishlists : rôle client ; le client est identifié par la session
//     (req.account.id_client), jamais par la requête (AB1, AB4) ;
//   - /wishlists : rôle bibliothécaire ; toutes les listes, ordonnées par date.

import { Router } from 'express';
import { requireRole } from '../middlewares/requireAuth.js';
import { parseEmptyQuery } from '../schemas/recommendationSchemas.js';
import { parseAllWishlistsQuery, parseMyWishlistsQuery, parseWishlistCreate } from '../schemas/wishlistSchemas.js';
import { allWishlists, createWishlist, myWishlists } from '../services/wishlistService.js';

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
