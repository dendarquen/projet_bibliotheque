// Limitation de débit par adresse IP (A06/A07, cas d'abus AB9).
//
// Pourquoi par IP EN PLUS du verrouillage par compte (migration 003) : sans
// limite par IP, un attaquant pourrait essayer un mot de passe courant sur des
// milliers de comptes différents (« pulvérisation »), chaque compte restant
// sous son seuil de verrouillage.
// Limite : le compteur est en mémoire, propre à chaque instance de l'API ; le
// verrouillage par compte, lui, est partagé via la base.

// Export nommé : l'export par défaut est déprécié (avertissement au démarrage).
// Protection contre les attaques par force brute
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

// Limite GLOBALE des demandes de recommandation (toutes sources confondues).
// Pourquoi globale et non par IP : le quota de 3 par client existe déjà ; cette
// limite borne le coût OpenAI total si de nombreux comptes sont utilisés en
// même temps (AB8). Pourquoi 503 AI_UNAVAILABLE : c'est, pour le client, un
// service momentanément saturé, et le code fait déjà partie du contrat.
export function aiRateLimiter({ windowMs = 60 * 1000, limit = 30 } = {}) {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator: () => 'recommandations',
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => {
      req.log?.warn({ event: 'ai_rate_limited' });
      next(new AppError(503, 'AI_UNAVAILABLE', 'Le service de recommandation est momentanément indisponible. Réessayez plus tard.'));
    },
  });
}

// Limite GÉNÉRALE par adresse IP sur toute l'API (jalon 7, décision du
// 2026-12-16 : 120 requêtes par minute). Pourquoi : une inondation automatisée
// (aspiration du catalogue, épuisement des connexions à la base) est coupée
// tôt et à bas coût ; un usage normal (quelques requêtes par page) en reste
// très loin. Placée avant la lecture du corps : une requête refusée ne coûte
// presque rien (AB14, A06).
export function apiRateLimiter({ windowMs = 60 * 1000, limit = 120 } = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => {
      req.log?.warn({ event: 'api_rate_limited', ip: req.ip });
      next(new AppError(429, 'RATE_LIMITED', 'Trop de requêtes, réessayez dans un instant.'));
    },
  });
}

// Remontée d'erreurs du frontend (F7, AB16) : endpoint public, donc limité
// plus strictement. Pourquoi : un navigateur en boucle d'erreurs ou un script
// malveillant ne doit pas pouvoir remplir le journal.
export function clientErrorRateLimiter({ windowMs = 60 * 1000, limit = 10 } = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => {
      req.log?.warn({ event: 'client_error_rate_limited', ip: req.ip });
      next(new AppError(429, 'RATE_LIMITED', 'Trop de requêtes, réessayez dans un instant.'));
    },
  });
}
