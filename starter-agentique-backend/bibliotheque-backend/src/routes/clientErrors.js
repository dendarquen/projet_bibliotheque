// POST /api/client-errors (F7) : le navigateur signale une erreur d'affichage.
//
// Comment : route publique (session facultative), débit limité par IP, corps
// strict, texte nettoyé de toute donnée personnelle probable, puis une ligne
// de journal « client_error ». Réponse 204, sans contenu.
// Pourquoi ne pas lier le rapport au compte connecté : l'erreur sert au
// diagnostic technique, l'identité n'y apporte rien (minimisation, RGPD).

import { Router } from 'express';
import { parseClientError } from '../schemas/clientErrorSchemas.js';
import { scrubText } from '../security/scrubText.js';

export function clientErrorsRouter({ limiter }) {
  const router = Router();
  router.post('/client-errors', limiter, (req, res) => {
    const report = parseClientError(req.body);
    req.log?.warn({
      event: 'client_error',
      message: scrubText(report.message),
      page: report.page,
      reportedAt: report.timestamp,
    });
    res.status(204).end();
  });
  return router;
}
