// Contrôle d'accès : session valide (requireAuth) et rôle (requireRole).
//
// Pourquoi l'identité ne vient QUE de la session : un identifiant ou un rôle
// envoyé dans l'URL ou le corps pourrait être modifié par le client (A01, AB4).

import { AppError } from '../errors.js';
import { loadActiveAccount } from '../services/authService.js';
import { ABSOLUTE_TIMEOUT_MS } from './session.js';

const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Veuillez vous connecter.');

// Supprime la session côté serveur. Pourquoi attendre la fin : la réponse 401
// ne doit partir qu'une fois la session réellement inutilisable.
function destroySession(req) {
  return new Promise((resolve) => req.session.destroy(() => resolve()));
}

// Pourquoi une fabrique : les tests réduisent la durée absolue pour la vérifier
// sans attendre 8 heures.
export function requireAuth({ absoluteTimeoutMs = ABSOLUTE_TIMEOUT_MS } = {}) {
  return async (req, res, next) => {
    const sessionUser = req.session?.user;
    if (!sessionUser) return next(unauthenticated());

    // Expiration absolue (8 h après la connexion), même si l'utilisateur est actif.
    if (Date.now() - sessionUser.authenticatedAt > absoluteTimeoutMs) {
      await destroySession(req);
      req.log?.info({ event: 'session_expired', accountId: sessionUser.accountId });
      return next(unauthenticated());
    }

    const account = await loadActiveAccount(sessionUser.accountId);
    if (!account) {
      await destroySession(req);
      req.log?.warn({ event: 'session_revoked', accountId: sessionUser.accountId });
      return next(unauthenticated());
    }

    req.account = account;
    return next();
  };
}

// À placer APRÈS requireAuth. Un rôle insuffisant reçoit 403 (il est connecté,
// mais n'a pas le droit) ; l'événement est journalisé pour repérer les
// tentatives répétées (AB2, A09).
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.account?.role)) {
      req.log?.warn({ event: 'forbidden', accountId: req.account?.id_compte, path: req.path });
      return next(new AppError(403, 'FORBIDDEN', "Vous n'avez pas accès à cette ressource."));
    }
    return next();
  };
}
