// Validation des requêtes des listes de souhaits (demande du 2026-12-18).
//
// Pourquoi des objets stricts : l'identité du client vient UNIQUEMENT de la
// session ; un champ clientId (ou tout autre) glissé dans la requête est
// refusé (400) au lieu d'être ignoré en silence, ce qui rend la tentative
// visible (AB4) et empêche d'écrire une liste au nom d'un autre client.

import { z } from 'zod';
import { isValidIsbn, normalizeIsbn } from '../domain/isbn.js';
import { MAX_BOOKS_PER_WISHLIST } from '../repositories/wishlistRepository.js';
import { pagination } from './clientSchemas.js';
import { parseOrThrow } from './validation.js';

// ISBN accepté avec tirets ou espaces, puis normalisé comme en base.
// Pourquoi max(20) avant la normalisation : une chaîne démesurée est refusée
// sans être traitée.
const isbnItem = z
  .string({ error: 'ISBN invalide.' })
  .max(20, { error: 'ISBN invalide.' })
  .transform(normalizeIsbn)
  .refine(isValidIsbn, { error: 'ISBN invalide.' });

const wishlistCreateSchema = z.strictObject({
  isbns: z
    .array(isbnItem, { error: 'La liste de livres est obligatoire.' })
    .min(1, { error: 'Choisissez au moins un livre.' })
    .max(MAX_BOOKS_PER_WISHLIST, { error: `${MAX_BOOKS_PER_WISHLIST} livres au maximum.` })
    // Pourquoi refuser plutôt que dédoublonner : un doublon révèle une
    // incohérence de l'interface ; la base l'aurait refusé de toute façon.
    .refine((isbns) => new Set(isbns).size === isbns.length, { error: 'Un même livre figure deux fois.' }),
});

// Express 5 laisse req.body à undefined quand la requête n'a pas de corps.
export const parseWishlistCreate = (body) => parseOrThrow(wishlistCreateSchema, body ?? {});

const myWishlistsSchema = z.strictObject(pagination);
export const parseMyWishlistsQuery = (query) => parseOrThrow(myWishlistsSchema, query, 'Paramètres invalides.');

// order : newest (plus récentes d'abord, par défaut) ou oldest ;
// status : all (par défaut), pending (en attente) ou processed (actées).
const allWishlistsSchema = z.strictObject({
  ...pagination,
  order: z.enum(['newest', 'oldest'], { error: 'newest ou oldest attendu.' }).default('newest'),
  status: z.enum(['all', 'pending', 'processed'], { error: 'all, pending ou processed attendu.' }).default('all'),
});
export const parseAllWishlistsQuery = (query) => parseOrThrow(allWishlistsSchema, query, 'Paramètres invalides.');

const reservationsSchema = z.strictObject(pagination);
export const parseReservationsQuery = (query) => parseOrThrow(reservationsSchema, query, 'Paramètres invalides.');

// Identifiant d'URL (liste ou réservation). Pourquoi undefined plutôt qu'une
// erreur 400 : le contrat répond 404 à un identifiant mal formé, comme pour
// les clients et les emprunts (on ne distingue pas « mal formé » d'« inconnu »).
const uuid = z.uuid();
export const parseIdParam = (raw) => (uuid.safeParse(raw).success ? raw : undefined);
