// Identifiant de requête et journal d'accès.
//
// Comment : chaque requête reçoit un identifiant aléatoire (renvoyé dans
// l'en-tête X-Request-Id) et un journal enfant `req.log` qui le porte ; une
// ligne est écrite à la fin de la réponse.
// Pourquoi : relier entre elles toutes les lignes d'une même requête (erreur,
// événement de sécurité) sans y mettre d'information personnelle ; l'usager qui
// signale un problème peut communiquer cet identifiant.
// Pourquoi `req.path` et non l'URL complète : la chaîne de requête peut
// contenir une saisie (recherche) qu'il est inutile de conserver.

import { randomUUID } from 'node:crypto';

export function requestLogger(logger) {
  return (req, res, next) => {
    const requestId = randomUUID();
    const startedAt = process.hrtime.bigint();
    req.id = requestId;
    req.log = logger.child({ requestId });
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      req.log.info({
        event: 'http_request',
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Number((process.hrtime.bigint() - startedAt) / 1_000_000n),
      });
    });
    next();
  };
}
