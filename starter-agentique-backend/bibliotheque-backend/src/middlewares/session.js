// Sessions serveur stockées dans PostgreSQL (ADR-004, règle A07).
//
// Pourquoi une session serveur plutôt qu'un jeton dans le navigateur : le
// navigateur ne détient qu'un identifiant aléatoire dans un cookie HttpOnly,
// illisible par JavaScript (protection contre le vol par XSS, AB11) ; la
// déconnexion ou la désactivation d'un compte supprime la session côté serveur,
// avec effet immédiat.

import connectPgSimple from 'connect-pg-simple';
import session from 'express-session';

// Expiration d'inactivité : 30 minutes, prolongée à chaque requête (rolling).
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
// Expiration absolue : 8 heures après la connexion, même en cas d'activité,
// vérifiée par requireAuth. Pourquoi : limiter la durée d'utilité d'une
// session volée ou d'un poste resté ouvert.
export const ABSOLUTE_TIMEOUT_MS = 8 * 60 * 60 * 1000;

// Pourquoi le préfixe « __Host- » en production : le navigateur refuse alors
// un cookie qui ne serait pas Secure, posé par un sous-domaine ou limité à un
// chemin ; un sous-domaine compromis ne peut pas imposer sa propre session.
// Ce préfixe exige HTTPS, d'où un nom simple en développement (HTTP local).
export function sessionCookieName(nodeEnv) {
  return nodeEnv === 'production' ? '__Host-bibliotheque.sid' : 'bibliotheque.sid';
}

export function sessionCookieOptions(nodeEnv) {
  return {
    httpOnly: true,
    // Secure en production seulement : le serveur de développement est en
    // HTTP local, où un cookie Secure ne serait pas posé.
    secure: nodeEnv === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: IDLE_TIMEOUT_MS,
  };
}

// Magasin PostgreSQL sur la table « session » créée par la migration 001.
// Pourquoi createTableIfMissing: false : le rôle applicatif n'a pas le droit de
// créer de table, et le schéma ne doit évoluer que par migration.
export function createPgSessionStore(pool) {
  const PgStore = connectPgSimple(session);
  return new PgStore({
    pool,
    tableName: 'session',
    createTableIfMissing: false,
    // Purge des sessions expirées toutes les 15 minutes.
    pruneSessionInterval: 15 * 60,
  });
}

export function createSessionMiddleware({ nodeEnv, secret, store }) {
  return session({
    name: sessionCookieName(nodeEnv),
    secret,
    store,
    // Pourquoi false : ne créer (ni stocker) de session que lors d'une
    // connexion réussie ; un visiteur anonyme ne reçoit aucun cookie.
    saveUninitialized: false,
    resave: false,
    rolling: true,
    // Pourquoi unset 'destroy' : à la déconnexion, la session est supprimée
    // du magasin, pas seulement vidée.
    unset: 'destroy',
    cookie: sessionCookieOptions(nodeEnv),
  });
}
