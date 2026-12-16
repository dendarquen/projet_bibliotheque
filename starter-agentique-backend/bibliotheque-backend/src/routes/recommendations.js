// Routes des recommandations d'emprunts (F6), réservées au rôle client.
//
// Comment : montées APRÈS requireAuth ; requireRole('client') sur chaque route.
// Le client est identifié par la session (req.account.id_client), jamais par
// la requête (AB1, AB4). La limite globale protège le budget OpenAI même si de
// nombreux comptes clients sont utilisés en même temps (AB8).

import { Router } from 'express';
import { requireRole } from '../middlewares/requireAuth.js';
import {
  parseEmptyBody,
  parseEmptyQuery,
  parseRecommendationHistoryQuery,
} from '../schemas/recommendationSchemas.js';
import { createRecommendationService } from '../services/recommendationService.js';

const client = requireRole('client');

export function recommendationsRouter({ recommender, aiRateLimiter }) {
  const service = createRecommendationService({ recommender });
  const router = Router();

  router.get('/me/recommendations/quota', client, async (req, res) => {
    parseEmptyQuery(req.query);
    res.json(await service.getQuota(req.account.id_client));
  });

  // Ordre : rôle, puis validation, puis limite globale. Pourquoi : une requête
  // refusée (mauvais rôle, champ en trop) ne consomme pas la limite commune.
  router.post('/me/recommendations', client, (req, res, next) => {
    parseEmptyBody(req.body);
    parseEmptyQuery(req.query);
    next();
  }, aiRateLimiter, async (req, res) => {
    res.status(201).json(await service.request(req.account.id_client, { log: req.log }));
  });

  router.get('/me/recommendations', client, async (req, res) => {
    res.json(await service.history(req.account.id_client, parseRecommendationHistoryQuery(req.query)));
  });

  return router;
}
