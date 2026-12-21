// Routes d'authentification du contrat d'API (docs/api-contract.md).
//
// Pourquoi aucun stockage ici : la session vit dans un cookie HttpOnly posé
// par le serveur ; le navigateur le joint seul (credentials: 'include' dans
// httpClient). Le code ne voit, ne copie ni ne conserve aucun jeton : une
// faille XSS ne pourrait donc pas le voler.

import { http } from './httpClient.js';

// Renvoie { user: { id, role, firstName, mustChangePassword, mfaSetupRequired } },
// ou { mfaRequired: true } pour un bibliothécaire à double authentification
// (étape 2 : verifyMfaLogin) ; 401 si identifiants refusés (ou
// TEMPORARY_PASSWORD_EXPIRED : provisoire expiré).
export function login(email, password) {
  return http.post('/auth/login', { email, password });
}

// Supprime la session côté serveur (204).
export function logout() {
  return http.post('/auth/logout');
}

// Restaure l'utilisateur après un rechargement de page ; 401 si pas de session.
export function fetchCurrentUser(options) {
  return http.get('/auth/me', options);
}

// Longueur minimale d'un mot de passe choisi (même règle que l'API).
export const MIN_PASSWORD_LENGTH = 12;

// Changement de mot de passe (audit OWASP, 7.4) → { user } ; le serveur pose
// un nouveau cookie de session et ferme les autres sessions du compte.
export function changePassword(currentPassword, newPassword) {
  return http.post('/auth/password', { currentPassword, newPassword });
}

// Double authentification du bibliothécaire (audit OWASP, 7.2).
// Étape 2 de la connexion, dans les 5 min : code à 6 chiffres ou code de
// secours → { user, recoveryCodesLeft? } ; 400 si faux, 401 si délai dépassé
// ou compte verrouillé (il faut alors recommencer depuis le mot de passe).
export function verifyMfaLogin(code) {
  return http.post('/auth/login/mfa', { code });
}

// Début d'activation → { secret, otpauthUri } ; 409 si déjà activée.
export function startMfaSetup() {
  return http.post('/auth/mfa/setup');
}

// Confirmation par un premier code → { recoveryCodes, user } ; 400 si faux.
export function confirmMfaSetup(code) {
  return http.post('/auth/mfa/confirm', { code });
}
