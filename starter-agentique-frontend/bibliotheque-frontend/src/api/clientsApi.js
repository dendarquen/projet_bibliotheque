// Appels des fiches clients (bibliothécaire) et de la fiche du client connecté.
//
// Pourquoi aucun numéro national n'est jamais lu ici : l'API ne renvoie que sa
// forme masquée (maskedNationalNumber) ; le numéro complet n'est envoyé qu'à la
// création ou à la correction d'une fiche, puis oublié par l'écran.

import { http } from './httpClient.js';

export const CLIENTS_PAGE_SIZE = 20;

export function fetchClients({ q, page = 1, pageSize = CLIENTS_PAGE_SIZE } = {}, options) {
  const params = new URLSearchParams();
  if (q && q.trim()) params.set('q', q.trim());
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return http.get(`/clients?${params}`, options);
}

export const fetchClient = (id, options) => http.get(`/clients/${encodeURIComponent(id)}`, options);
// Réponse : { client, temporaryPassword, temporaryPasswordExpiresAt } (mot de
// passe montré une seule fois, valable 7 jours).
export const createClient = (client) => http.post('/clients', client);
// Réinitialisation au guichet (client qui a oublié son mot de passe) →
// { temporaryPassword, temporaryPasswordExpiresAt }. Corps vide.
export const resetClientPassword = (id) => http.post(`/clients/${encodeURIComponent(id)}/password-reset`);
export const updateClient = (id, client) => http.put(`/clients/${encodeURIComponent(id)}`, client);

// Fiche du client connecté : identité tirée de la session par l'API.
export const fetchMyProfile = (options) => http.get('/me', options);
