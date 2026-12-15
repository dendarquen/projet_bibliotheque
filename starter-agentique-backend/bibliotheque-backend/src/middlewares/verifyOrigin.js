// Contrôle de l'en-tête Origin sur les requêtes modifiantes (CSRF, ADR-004).
//
// Pourquoi : un site malveillant peut faire envoyer par le navigateur de la
// victime une requête POST vers l'API. Le cookie SameSite=Strict bloque déjà
// l'envoi du cookie depuis un autre site ; ce contrôle est une seconde barrière
// indépendante (défense en profondeur). Le navigateur fixe lui-même l'en-tête
// Origin : un script de la page attaquante ne peut pas le falsifier.
// Pourquoi refuser aussi une requête SANS Origin : le contrat d'API exige que
// l'en-tête corresponde ; les navigateurs actuels l'envoient toujours sur les
// requêtes POST/PUT/PATCH/DELETE émises par fetch.

import { AppError } from '../errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function verifyOrigin(allowedOrigin) {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();

    if (req.get('origin') !== allowedOrigin) {
      req.log?.warn({ event: 'origin_rejected', method: req.method, path: req.path, ip: req.ip });
      return next(new AppError(403, 'FORBIDDEN', 'Origine de la requête non autorisée.'));
    }
    return next();
  };
}
