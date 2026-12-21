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
//
// Traitement par le bibliothécaire (migration 007, décisions du 2026-12-18) :
// les listes sont actées dans leur ordre d'arrivée (premier arrivé, premier
// servi), chacune en entier : pour chaque livre, dans l'ordre de préférence
// du client, le premier exemplaire libre est RÉSERVÉ 7 jours, sinon le livre
// est « non honoré ». Un exemplaire réservé n'est plus libre pour les listes
// suivantes. L'ordre est imposé PAR LE SERVEUR (409 si une liste plus
// ancienne attend), pas seulement par l'écran.

import { getPool, withTransaction } from '../db/pool.js';
import { isPgError, PG_CHECK_VIOLATION, PG_UNIQUE_VIOLATION } from '../db/dbErrors.js';
import { AppError } from '../errors.js';
import { findBooksDetails } from '../repositories/recommendationRepository.js';
import {
  cancelReservation as cancelActiveReservation,
  closeExpiredReservations,
  findActiveReservationsPage,
  findAllWishlistsPage,
  findAvailableIsbns,
  findClientWishlistsPage,
  findDailyWindow,
  findNextPendingId,
  findWishedIsbns,
  findWishlistForLibrarian,
  insertWishedBooks,
  insertWishlist,
  lockClient,
  lockProcessing,
  lockWishlist,
  markProcessed,
  reservationExists,
  reserveFirstFreeCopy,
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

// Valeurs de la base → valeurs du contrat d'API (anglais, comme les autres codes).
const OUTCOMES = { reserve: 'reserved', non_honore: 'not_honored' };
const RESERVATION_STATUSES = { active: 'active', emprunte: 'borrowed', annule: 'cancelled', expire: 'expired' };

// Une ligne de liste : le livre, puis (une fois la liste actée) son résultat
// et sa réservation éventuelle (numéro d'exemplaire, échéance, état).
function toLine(line, details) {
  return {
    ...toBook(details.get(line.isbn)),
    outcome: OUTCOMES[line.outcome] ?? null,
    reservation: line.reservationId
      ? {
          id: line.reservationId,
          copyNumber: line.copyNumber,
          expiresAt: toIso(line.expiresAt),
          status: RESERVATION_STATUSES[line.status] ?? null,
        }
      : null,
  };
}

// Remplace chaque ligne par le détail du livre, dans l'ordre du client.
// `available` reflète l'état ACTUEL du livre (même règle que l'historique des
// suggestions). Lignes reçues : soit des objets { isbn, … } (listes lues en
// base), soit de simples ISBN (liste juste créée).
async function withBookDetails(rows) {
  const linesOf = (row) => row.lines.map((line) => (typeof line === 'string' ? { isbn: line } : line));
  const details = new Map(
    (await findBooksDetails([...new Set(rows.flatMap((row) => linesOf(row).map((line) => line.isbn)))]))
      .map((row) => [row.isbn, row]),
  );
  return (row) => linesOf(row).filter((line) => details.has(line.isbn)).map((line) => toLine(line, details));
}

// Format commun d'une liste ; `client` et `isNext` seulement pour le bibliothécaire.
function toWishlist(row, books, { withClient = false } = {}) {
  return {
    id: row.id_liste,
    createdAt: toIso(row.date_heure),
    processedAt: toIso(row.date_traitement),
    ...(withClient && {
      client: { id: row.id_client, lastName: row.nom, firstName: row.prenom },
      isNext: row.is_next === true,
    }),
    books: books(row),
  };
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
  const created = { ...saved, date_traitement: null, lines: isbns };
  const books = await withBookDetails([created]);
  return { wishlist: toWishlist(created, books) };
}

export async function myWishlists(clientId, { page, pageSize }) {
  const { total, rows } = await findClientWishlistsPage(clientId, { limit: pageSize, offset: (page - 1) * pageSize });
  const books = await withBookDetails(rows);
  return {
    items: rows.map((row) => toWishlist(row, books)),
    page,
    pageSize,
    total,
  };
}

// Toutes les listes (bibliothécaire), filtrées par état (status) et triées
// par date et heure d'enregistrement (order). Le client est désigné par son
// identifiant opaque et son nom : jamais par son numéro national.
export async function allWishlists({ status, order, page, pageSize }) {
  const { total, rows } = await findAllWishlistsPage({ status, order, limit: pageSize, offset: (page - 1) * pageSize });
  const books = await withBookDetails(rows);
  return {
    items: rows.map((row) => toWishlist(row, books, { withClient: true })),
    page,
    pageSize,
    status,
    order,
    total,
  };
}

const conflict = (message) => new AppError(409, 'CONFLICT', message);

// Acte une liste (bibliothécaire). `accountId` : compte de la session, gardé
// pour savoir qui a traité la liste.
export async function processWishlist(wishlistId, accountId, { log } = {}) {
  try {
    const reserved = await withTransaction(async (db) => {
      // Un traitement à la fois (verrou relâché à la fin de la transaction).
      await lockProcessing(db);
      const wishlist = wishlistId ? await lockWishlist(db, wishlistId) : undefined;
      if (!wishlist) throw new AppError(404, 'NOT_FOUND', 'Liste de souhaits introuvable.');
      if (wishlist.date_traitement) throw conflict('Cette liste a déjà été actée.');
      // Premier arrivé, premier servi : seule la plus ancienne liste en attente
      // peut être actée.
      if ((await findNextPendingId(db)) !== wishlist.id_liste) {
        throw conflict("Une liste plus ancienne attend d'être actée : traitez les listes dans leur ordre d'arrivée.");
      }
      await closeExpiredReservations(db);
      let count = 0;
      for (const isbn of await findWishedIsbns(db, wishlist.id_liste)) {
        if (await reserveFirstFreeCopy(db, { wishlistId: wishlist.id_liste, isbn, clientId: wishlist.id_client })) count += 1;
      }
      await markProcessed(db, { wishlistId: wishlist.id_liste, accountId });
      return count;
    });
    // Journal : qui a acté quelle liste (identifiants opaques, audit 9.1) et
    // des nombres ; jamais les titres ni l'identité du client.
    log?.info({ event: 'wishlist_processed', accountId, wishlistId, reserved });
  } catch (error) {
    // Un garde-fou de la base a refusé (exemplaire pris au même instant par
    // un prêt) : rien n'a été enregistré, la liste reste en attente.
    if (isPgError(error, PG_CHECK_VIOLATION) || isPgError(error, PG_UNIQUE_VIOLATION)) {
      throw conflict('Un exemplaire vient de changer d\'état : la liste n\'a pas été actée, réessayez.');
    }
    throw error;
  }
  const row = await findWishlistForLibrarian(getPool(), wishlistId);
  const books = await withBookDetails([row]);
  return { wishlist: toWishlist(row, books, { withClient: true }) };
}

// Réservations en cours (bibliothécaire), celles qui expirent le plus tôt d'abord.
export async function activeReservations({ page, pageSize }) {
  const { total, rows } = await findActiveReservationsPage({ limit: pageSize, offset: (page - 1) * pageSize });
  return {
    items: rows.map((row) => ({
      id: row.id_reservation,
      reservedAt: toIso(row.date_reservation),
      expiresAt: toIso(row.date_expiration),
      isbn: row.isbn,
      title: row.titre,
      copyNumber: row.numero_exemplaire,
      client: { id: row.id_client, lastName: row.nom, firstName: row.prenom },
    })),
    page,
    pageSize,
    total,
  };
}

// Annule une réservation en cours : l'exemplaire redevient libre.
export async function cancelReservation(reservationId, { log, accountId } = {}) {
  // Identifiant mal formé : même réponse qu'un identifiant inconnu.
  if (!reservationId) throw new AppError(404, 'NOT_FOUND', 'Réservation introuvable.');
  await withTransaction(async (db) => {
    if (await cancelActiveReservation(db, reservationId)) return;
    if (await reservationExists(db, reservationId)) {
      throw conflict("Cette réservation n'est plus en cours (déjà empruntée, annulée ou expirée).");
    }
    throw new AppError(404, 'NOT_FOUND', 'Réservation introuvable.');
  });
  // Journal des actions (audit 9.1) : qui a annulé quelle réservation.
  log?.info({ event: 'reservation_cancelled', accountId, reservationId });
}
