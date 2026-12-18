// Règles de consultation du catalogue.
//
// Pourquoi une couche service : elle traduit les lignes SQL (noms français du
// MLD) vers les champs du contrat d'API (anglais). Les routes ne voient jamais
// le SQL, et le SQL ne voit jamais le format HTTP.

import { AppError } from '../errors.js';
import {
  countAuthors,
  countBooks,
  findAllCategories,
  findAuthorById,
  findAuthorsPage,
  findBooksByAuthor,
  findBookByIsbn,
  findBooksPage,
  findCopiesByIsbn,
} from '../repositories/catalogRepository.js';

export const bookNotFound = () => new AppError(404, 'NOT_FOUND', 'Livre introuvable.');

export const toCategory = (row) => ({ id: row.id_categorie, name: row.libelle });
export const toAuthor = (row) => ({ id: row.id_auteur, firstName: row.prenom, lastName: row.nom });
// Réponse de création / modification d'un auteur : avec sa description.
export const toAuthorWithStyle = (row) => ({ ...toAuthor(row), writingStyle: row.style_ecriture ?? null });
export const authorNotFound = () => new AppError(404, 'NOT_FOUND', 'Auteur introuvable.');
export const toCopy = (row) => ({
  id: row.id_exemplaire,
  copyNumber: row.numero_exemplaire,
  publisher: row.maison_edition,
  available: row.disponible,
  // Réservé pour un client (liste de souhaits actée, migration 007) : explique
  // au bibliothécaire pourquoi une copie présente en rayon est indisponible.
  reserved: row.reserve,
});

// `retired` n'est exposé qu'au bibliothécaire : pour le public, un livre
// retiré n'existe plus (404), le champ n'aurait donc aucun sens.
export function toBookDetail(row, { librarian = false } = {}) {
  return {
    isbn: row.isbn,
    title: row.titre,
    category: { id: row.id_categorie, name: row.categorie },
    authors: row.auteurs,
    available: row.exemplaires_disponibles > 0,
    availableCopies: row.exemplaires_disponibles,
    totalCopies: row.exemplaires_total,
    // Résumé du livre ou null : seulement dans le détail, pas dans la liste
    // (inutile pour parcourir le catalogue, et des réponses plus légères).
    summary: row.resume ?? null,
    ...(librarian && { retired: row.retire }),
  };
}

export async function listCategories() {
  const rows = await findAllCategories();
  return { items: rows.map(toCategory) };
}

// Pourquoi compter puis lire la page : le frontend a besoin du total pour
// afficher le nombre de pages, y compris quand la page demandée est vide
// (au-delà de la dernière).
export async function searchBooks({ search, categoryId, page, pageSize, includeRetired = false }) {
  const criteria = { categoryId, search, includeRetired };
  const [total, rows] = await Promise.all([
    countBooks(criteria),
    findBooksPage({ ...criteria, limit: pageSize, offset: (page - 1) * pageSize }),
  ]);

  return {
    items: rows.map((row) => ({
      isbn: row.isbn,
      title: row.titre,
      category: row.categorie,
      authors: row.auteurs,
      available: row.disponible,
      ...(includeRetired && { retired: row.retire }),
    })),
    page,
    pageSize,
    total,
  };
}

// Détail public : un livre retiré répond 404, comme un ISBN inconnu.
// Le bibliothécaire (includeRetired) le voit, avec le champ `retired`.
export async function getBook(isbn, { includeRetired = false } = {}) {
  const row = isbn ? await findBookByIsbn(isbn) : undefined;
  if (!row || (row.retire && !includeRetired)) throw bookNotFound();
  return toBookDetail(row, { librarian: includeRetired });
}

// Exemplaires d'un livre, retiré ou non (route réservée au bibliothécaire).
export async function listCopies(isbn) {
  if (!isbn || !(await findBookByIsbn(isbn))) throw bookNotFound();
  const rows = await findCopiesByIsbn(isbn);
  return { items: rows.map(toCopy) };
}

// Fiche publique d'un auteur : description et livres au catalogue.
// Pourquoi deux requêtes en parallèle : l'auteur existe même sans livre
// (liste vide) ; une jointure unique compliquerait ce cas sans rien gagner.
export async function getAuthor(authorId) {
  if (!authorId) throw authorNotFound();
  const [row, books] = await Promise.all([findAuthorById(authorId), findBooksByAuthor(authorId)]);
  if (!row) throw authorNotFound();
  return {
    ...toAuthorWithStyle(row),
    books: books.map((book) => ({
      isbn: book.isbn,
      title: book.titre,
      category: book.categorie,
      available: book.disponible,
    })),
  };
}

export async function searchAuthors({ search, page, pageSize }) {
  const [total, rows] = await Promise.all([
    countAuthors({ search }),
    findAuthorsPage({ search, limit: pageSize, offset: (page - 1) * pageSize }),
  ]);
  return { items: rows.map(toAuthor), page, pageSize, total };
}
