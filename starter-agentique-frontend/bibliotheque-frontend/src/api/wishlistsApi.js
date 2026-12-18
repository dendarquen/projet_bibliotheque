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
// Ordre des listes pour le bibliothécaire : seules valeurs admises par l'API.
export const WISHLIST_ORDERS = Object.freeze({ newest: 'newest', oldest: 'oldest' });

export const createWishlist = (isbns) => http.post('/me/wishlists', { isbns });

export const fetchMyWishlists = ({ page = 1 } = {}, options) =>
  http.get(`/me/wishlists?page=${page}&pageSize=${MY_WISHLISTS_PAGE_SIZE}`, options);

// URLSearchParams encode chaque valeur : rien ne peut ajouter de paramètre.
export function fetchAllWishlists({ order = WISHLIST_ORDERS.newest, page = 1 } = {}, options) {
  const params = new URLSearchParams({ order, page: String(page), pageSize: String(ALL_WISHLISTS_PAGE_SIZE) });
  return http.get(`/wishlists?${params}`, options);
}
