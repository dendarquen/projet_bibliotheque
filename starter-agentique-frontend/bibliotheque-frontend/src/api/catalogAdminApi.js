// Appels de gestion du catalogue (bibliothécaire), contrat d'API « Catalogue ».
//
// Pourquoi un module distinct du catalogue public : on voit d'un coup d'œil
// quelles requêtes modifient des données. Ces appels ne sont qu'une commodité :
// l'API vérifie elle-même session et rôle (un client reçoit 403).
// Chaque identifiant est encodé : il ne peut pas modifier le chemin appelé.

import { http } from './httpClient.js';

const enc = encodeURIComponent;

export const createBook = (book) => http.post('/books', book);
export const updateBook = (isbn, book) => http.put(`/books/${enc(isbn)}`, book);
export const deleteBook = (isbn) => http.delete(`/books/${enc(isbn)}`);

export const fetchCopies = (isbn, options) => http.get(`/books/${enc(isbn)}/copies`, options);
export const createCopy = (isbn, copy) => http.post(`/books/${enc(isbn)}/copies`, copy);
export const updateCopy = (id, copy) => http.put(`/copies/${enc(id)}`, copy);
export const deleteCopy = (id) => http.delete(`/copies/${enc(id)}`);

export const createCategory = (category) => http.post('/categories', category);
export const updateCategory = (id, category) => http.put(`/categories/${enc(id)}`, category);

export const createAuthor = (author) => http.post('/authors', author);
export const updateAuthor = (id, author) => http.put(`/authors/${enc(id)}`, author);
export const deleteAuthor = (id) => http.delete(`/authors/${enc(id)}`);
