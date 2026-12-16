// Appels du catalogue public (contrat d'API, section « Catalogue »).
//
// Pourquoi construire la requête ici : les écrans manipulent des critères
// (texte, catégorie, page) ; ce module seul sait comment ils s'écrivent dans
// l'URL. Les critères vides sont omis, car l'API refuse les paramètres
// invalides (ex. category=) au lieu de les ignorer.

import { http } from './httpClient.js';

export const CATALOG_PAGE_SIZE = 10;

export function fetchCategories(options) {
  return http.get('/categories', options);
}

// includeRetired : variante réservée au bibliothécaire (livres retirés inclus).
export function buildBooksQuery({ q, category, page = 1, pageSize = CATALOG_PAGE_SIZE, includeRetired = false }) {
  const params = new URLSearchParams();
  // URLSearchParams encode les caractères spéciaux (&, #, espaces…) : un texte
  // saisi ne peut pas ajouter de paramètre à la requête.
  if (q && q.trim()) params.set('q', q.trim());
  if (category) params.set('category', String(category));
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  if (includeRetired) params.set('includeRetired', 'true');
  return params.toString();
}

export function fetchBooks(criteria, options) {
  return http.get(`/books?${buildBooksQuery(criteria)}`, options);
}

// Pourquoi encodeURIComponent : l'ISBN vient de l'URL de la page, modifiable à
// la main ; encodé, il ne peut pas changer le chemin appelé (« ../ », « ? »).
export function fetchBook(isbn, { includeRetired = false } = {}, options) {
  const query = includeRetired ? '?includeRetired=true' : '';
  return http.get(`/books/${encodeURIComponent(isbn)}${query}`, options);
}

// Fiche d'un auteur (style d'écriture et livres au catalogue). Identifiant
// encodé pour la même raison que l'ISBN ci-dessus.
export function fetchAuthor(id, options) {
  return http.get(`/authors/${encodeURIComponent(id)}`, options);
}

export function fetchAuthors({ q, page = 1, pageSize = CATALOG_PAGE_SIZE } = {}, options) {
  const params = new URLSearchParams();
  if (q && q.trim()) params.set('q', q.trim());
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return http.get(`/authors?${params}`, options);
}
