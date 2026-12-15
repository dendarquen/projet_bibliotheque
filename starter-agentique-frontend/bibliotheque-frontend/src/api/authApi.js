// Routes d'authentification du contrat d'API (docs/api-contract.md).
//
// Pourquoi aucun stockage ici : la session vit dans un cookie HttpOnly posé
// par le serveur ; le navigateur le joint seul (credentials: 'include' dans
// httpClient). Le code ne voit, ne copie ni ne conserve aucun jeton : une
// faille XSS ne pourrait donc pas le voler.

import { http } from './httpClient.js';

// Renvoie { user: { id, role, firstName } } ; 401 si identifiants refusés.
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
