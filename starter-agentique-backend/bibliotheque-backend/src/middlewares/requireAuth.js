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
    // Mot de passe changé ou réinitialisé depuis l'ouverture de cette session
    // (audit OWASP, 7.4) : la session est refusée. Pourquoi : après un
    // changement de mot de passe (soupçon de vol, oubli), personne ne doit
    // pouvoir continuer avec une session ouverte AVANT, sur un autre poste.
    // `?? 1` : sessions ouvertes avant la migration 008 (version initiale).
    // Mot de passe provisoire expiré en cours de session : même refus.
    const versionChanged = (sessionUser.passwordVersion ?? 1) !== account.version_mot_de_passe;
    if (versionChanged || account.provisoire_expire) {
      await destroySession(req);
      req.log?.info({
        event: 'session_revoked',
        reason: versionChanged ? 'password_changed' : 'temporary_password_expired',
        accountId: sessionUser.accountId,
      });
      return next(unauthenticated());
    }

    req.account = account;
    return next();
  };
}

// À placer APRÈS requireAuth et après les routes de session (me, logout,
// changement de mot de passe). Tant que le mot de passe est provisoire, TOUT
// le reste est refusé (403 PASSWORD_CHANGE_REQUIRED). Pourquoi côté serveur :
// l'écran de changement imposé par l'interface ne protège rien ; un client
// pourrait appeler l'API directement et garder indéfiniment le mot de passe
// remis sur papier (audit OWASP, 7.4).
export function requirePasswordChanged() {
  return (req, res, next) => {
    if (req.account?.provisoire) {
      return next(new AppError(403, 'PASSWORD_CHANGE_REQUIRED', "Choisissez d'abord votre propre mot de passe."));
    }
    return next();
  };
}

// Double authentification du bibliothécaire (audit OWASP 7.2) : tant qu'elle
// n'est pas activée, seules les routes de session et d'activation (montées
// avant) sont permises ; tout le reste → 403 MFA_SETUP_REQUIRED. Pourquoi :
// sans cela, il suffirait de ne jamais l'activer pour s'en passer.
export function requireMfaEnrolled({ enforce = true } = {}) {
  return (req, res, next) => {
    if (enforce && req.account?.role === 'bibliothecaire' && !req.account.totp_actif) {
      return next(new AppError(403, 'MFA_SETUP_REQUIRED', "Activez d'abord la double authentification."));
    }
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
