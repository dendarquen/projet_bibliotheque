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

export function buildBooksQuery({ q, category, page = 1, pageSize = CATALOG_PAGE_SIZE }) {
  const params = new URLSearchParams();
  // URLSearchParams encode les caractères spéciaux (&, #, espaces…) : un texte
  // saisi ne peut pas ajouter de paramètre à la requête.
  if (q && q.trim()) params.set('q', q.trim());
  if (category) params.set('category', String(category));
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return params.toString();
}

export function fetchBooks(criteria, options) {
  return http.get(`/books?${buildBooksQuery(criteria)}`, options);
}
