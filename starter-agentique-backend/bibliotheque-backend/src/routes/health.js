// GET /api/health — route publique du contrat d'API.
//
// Pourquoi si peu d'information : une sonde de supervision a seulement besoin de
// savoir que l'API répond. Version, dépendances ou état détaillé de la base
// aideraient un attaquant à cibler une vulnérabilité connue (A02).
// La connexion à la base est vérifiée au démarrage (src/server.js) : l'API ne
// démarre pas sans elle.

import { Router } from 'express';

export const healthRouter = Router();

healthRouter.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});
