// Limitation de débit par adresse IP (A06/A07, cas d'abus AB9).
//
// Pourquoi par IP EN PLUS du verrouillage par compte (migration 003) : sans
// limite par IP, un attaquant pourrait essayer un mot de passe courant sur des
// milliers de comptes différents (« pulvérisation »), chaque compte restant
// sous son seuil de verrouillage.
// Limite : le compteur est en mémoire, propre à chaque instance de l'API ; le
// verrouillage par compte, lui, est partagé via la base.

// Export nommé : l'export par défaut est déprécié (avertissement au démarrage).
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../errors.js';

export function loginRateLimiter({ windowMs = 15 * 60 * 1000, limit = 20 } = {}) {
  return rateLimit({
    windowMs,
    limit,
    // En-tête RateLimit normalisé : le client sait quand réessayer.
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Pourquoi passer par le gestionnaire d'erreurs central : réponse au format
    // du contrat (RATE_LIMITED) et événement de sécurité journalisé.
    handler: (req, res, next) => {
      req.log?.warn({ event: 'login_rate_limited', ip: req.ip });
      next(new AppError(429, 'RATE_LIMITED', 'Trop de tentatives, réessayez plus tard.'));
    },
  });
}
