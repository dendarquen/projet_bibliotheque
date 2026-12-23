// Appels des listes de souhaits (contrat d'API : « Listes de souhaits »).
//
// Pourquoi aucun identifiant de client : l'API identifie le client par sa
// session ; elle refuse même tout paramètre de ce genre (AB4).
// Pourquoi seulement des ISBN dans le corps : le serveur relit lui-même le
// titre et la disponibilité ; le navigateur ne peut rien lui imposer.

import { http } from './httpClient.js';

// Limites décidées le 2026-12-18 ; l'API les applique de toute façon.
export const MAX_BOOKS_PER_WISHLIST = 10;
export const WISHLIST_DAILY_LIMIT = 5;
export const MY_WISHLISTS_PAGE_SIZE = 5;
export const ALL_WISHLISTS_PAGE_SIZE = 10;
export const RESERVATIONS_PAGE_SIZE = 20;
// Ordre et état des listes pour le bibliothécaire : seules valeurs admises par l'API.
export const WISHLIST_ORDERS = Object.freeze({ newest: 'newest', oldest: 'oldest' });
export const WISHLIST_STATUSES = Object.freeze({ all: 'all', pending: 'pending', processed: 'processed' });

export const createWishlist = (isbns) => http.post('/me/wishlists', { isbns });

// ISBN refusés par le serveur (livre plus disponible) lors d'une création.
// Pourquoi d'après les champs « isbns.N » : ils désignent la position du livre
// dans la liste ENVOYÉE (pas dans la liste affichée, qui a pu changer).
// Partagé par « Ma liste de souhaits » et « Mes recommandations ».
export function refusedIsbns(error, sentIsbns) {
  if (error.code !== 'VALIDATION_ERROR' || !error.fields) return new Set();
  const refused = new Set();
  for (const key of Object.keys(error.fields)) {
    const match = /^isbns\.(\d+)$/.exec(key);
    if (match && sentIsbns[Number(match[1])]) refused.add(sentIsbns[Number(match[1])]);
  }
  return refused;
}

export const fetchMyWishlists = ({ page = 1 } = {}, options) =>
  http.get(`/me/wishlists?page=${page}&pageSize=${MY_WISHLISTS_PAGE_SIZE}`, options);

// URLSearchParams encode chaque valeur : rien ne peut ajouter de paramètre.
export function fetchAllWishlists(
  { status = WISHLIST_STATUSES.all, order = WISHLIST_ORDERS.newest, page = 1 } = {},
  options,
) {
  const params = new URLSearchParams({ status, order, page: String(page), pageSize: String(ALL_WISHLISTS_PAGE_SIZE) });
  return http.get(`/wishlists?${params}`, options);
}

// Acter une liste (bibliothécaire) : corps vide, le serveur décide de tout
// (ordre d'arrivée, exemplaires libres). Pourquoi encodeURIComponent :
// l'identifiant ne peut pas changer le chemin appelé.
export const processWishlist = (id) => http.post(`/wishlists/${encodeURIComponent(id)}/process`);

export const fetchReservations = ({ page = 1 } = {}, options) =>
  http.get(`/reservations?page=${page}&pageSize=${RESERVATIONS_PAGE_SIZE}`, options);

export const cancelReservation = (id) => http.post(`/reservations/${encodeURIComponent(id)}/cancel`);

// Remise au client : la réservation devient un emprunt officiel, daté du jour
// par le serveur ; corps vide (client et exemplaire sont ceux de la réservation).
export const borrowReservation = (id) => http.post(`/reservations/${encodeURIComponent(id)}/borrow`);
