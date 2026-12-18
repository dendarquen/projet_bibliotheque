// Listes de souhaits des clients (demande du 2026-12-18).
//
// Règles :
//   - une liste ne contient que des livres du catalogue EFFECTIVEMENT
//     disponibles au moment de la validation (non retirés, au moins un
//     exemplaire sans prêt en cours) ; c'est le serveur qui le vérifie, le
//     frontend ne fait qu'aider (un appel direct à l'API est toujours possible) ;
//   - au plus 10 livres par liste et 5 listes par client sur 24 heures
//     glissantes, contre le remplissage massif de la base ;
//   - la date et l'heure sont posées par la base au moment de l'enregistrement.
// Pourquoi une transaction : la liste et ses livres sont enregistrés ensemble
// ou pas du tout ; un refus ne laisse jamais de liste partielle.

import { withTransaction } from '../db/pool.js';
import { AppError } from '../errors.js';
import { findBooksDetails } from '../repositories/recommendationRepository.js';
import {
  findAllWishlistsPage,
  findAvailableIsbns,
  findClientWishlistsPage,
  findDailyWindow,
  insertWishedBooks,
  insertWishlist,
  lockClient,
  WISHLIST_DAILY_LIMIT,
} from '../repositories/wishlistRepository.js';

function toIso(value) {
  return value ? new Date(value).toISOString() : null;
}

const limitReached = (nextAvailableAt) =>
  new AppError(
    429,
    'QUOTA_EXCEEDED',
    `Vous avez atteint la limite de ${WISHLIST_DAILY_LIMIT} listes de souhaits sur 24 heures. Merci de patienter.`,
    undefined,
    { nextAvailableAt: toIso(nextAvailableAt) },
  );

// Pourquoi un même message pour « inconnu », « retiré » et « indisponible » :
// le client n'a pas à savoir pourquoi, seulement que ce livre ne peut pas
// figurer dans sa liste maintenant ; le champ indique lequel (isbns.N).
const UNAVAILABLE = "Ce livre n'est plus disponible.";

const toBook = (row) => ({
  isbn: row.isbn,
  title: row.title,
  category: row.category,
  authors: row.authors,
  available: row.available,
});

// Remplace chaque ISBN par son détail, dans l'ordre du client. `available`
// reflète l'état ACTUEL du livre (même règle que l'historique des suggestions).
async function withBookDetails(rows) {
  const details = new Map(
    (await findBooksDetails([...new Set(rows.flatMap((row) => row.isbns))])).map((row) => [row.isbn, row]),
  );
  return (isbns) => isbns.filter((isbn) => details.has(isbn)).map((isbn) => toBook(details.get(isbn)));
}

// `clientId` vient TOUJOURS de la session (AB1, AB4).
export async function createWishlist(clientId, { isbns }, { log } = {}) {
  const saved = await withTransaction(async (db) => {
    if (!(await lockClient(db, clientId))) throw new AppError(404, 'NOT_FOUND', 'Client introuvable.');
    const window = await findDailyWindow(db, clientId);
    if (window.used >= WISHLIST_DAILY_LIMIT) throw limitReached(window.next_available_at);

    const available = await findAvailableIsbns(db, isbns);
    const fields = {};
    isbns.forEach((isbn, index) => {
      if (!available.has(isbn)) fields[`isbns.${index}`] = UNAVAILABLE;
    });
    if (Object.keys(fields).length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Certains livres ne sont plus disponibles.', fields);
    }

    const wishlist = await insertWishlist(db, clientId);
    await insertWishedBooks(db, { wishlistId: wishlist.id_liste, isbns });
    return wishlist;
  });

  // Journal : un événement et un nombre, jamais les titres ni l'identité.
  log?.info({ event: 'wishlist_created', books: isbns.length });
  const books = await withBookDetails([{ isbns }]);
  return { wishlist: { id: saved.id_liste, createdAt: toIso(saved.date_heure), books: books(isbns) } };
}

export async function myWishlists(clientId, { page, pageSize }) {
  const { total, rows } = await findClientWishlistsPage(clientId, { limit: pageSize, offset: (page - 1) * pageSize });
  const books = await withBookDetails(rows);
  return {
    items: rows.map((row) => ({ id: row.id_liste, createdAt: toIso(row.date_heure), books: books(row.isbns) })),
    page,
    pageSize,
    total,
  };
}

// Toutes les listes (bibliothécaire). Le client est désigné par son
// identifiant opaque et son nom : jamais par son numéro national.
export async function allWishlists({ order, page, pageSize }) {
  const { total, rows } = await findAllWishlistsPage({ order, limit: pageSize, offset: (page - 1) * pageSize });
  const books = await withBookDetails(rows);
  return {
    items: rows.map((row) => ({
      id: row.id_liste,
      createdAt: toIso(row.date_heure),
      client: { id: row.id_client, lastName: row.nom, firstName: row.prenom },
      books: books(row.isbns),
    })),
    page,
    pageSize,
    order,
    total,
  };
}
