// Validation des paramètres de recherche du catalogue (GET /api/books), avec zod.
//
// Pourquoi une liste blanche stricte (strictObject) : tout paramètre inconnu ou
// mal formé est refusé (400) au lieu d'être ignoré en silence ; une faute de
// frappe côté frontend se voit immédiatement, et rien d'inattendu n'atteint la
// base (A05).

import { z } from 'zod';
import { parseOrThrow } from './validation.js';

const MAX_SEARCH_LENGTH = 100;
const MAX_PAGE_SIZE = 100; // Plafond du contrat d'API (AB14).
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE = 10_000;
const MAX_SMALLINT = 32_767; // Type de id_categorie.

// Entier strictement positif, transmis en texte dans l'URL.
// Pourquoi une expression régulière avant la conversion : Number(' 1e2 ') vaut
// 100 ; on n'accepte que la forme exacte attendue (des chiffres, rien d'autre).
// Pourquoi z.string() d'abord : Express transmet un tableau pour ?page=1&page=2,
// qui est ainsi refusé avec le même message.
function positiveIntParam(max, message) {
  return z
    .string({ error: message })
    .regex(/^\d{1,6}$/, { error: message })
    .transform(Number)
    .pipe(z.number().int().min(1, { error: message }).max(max, { error: message }));
}

// Une recherche vide ou faite d'espaces est traitée comme absente.
const searchText = z
  .string({ error: 'Une seule valeur texte est attendue.' })
  .max(MAX_SEARCH_LENGTH, { error: `${MAX_SEARCH_LENGTH} caractères au maximum.` })
  .transform((text) => text.trim() || undefined)
  .optional();

const pagination = {
  page: positiveIntParam(MAX_PAGE, `Entier entre 1 et ${MAX_PAGE} attendu.`).default(1),
  pageSize: positiveIntParam(MAX_PAGE_SIZE, `Entier entre 1 et ${MAX_PAGE_SIZE} attendu.`).default(DEFAULT_PAGE_SIZE),
};

// Booléen d'URL : uniquement « true » ou « false », rien d'autre (pas « 1 »,
// « oui »…), pour qu'une faute de frappe soit refusée plutôt que mal comprise.
export const booleanParam = z
  .enum(['true', 'false'], { error: 'true ou false attendu.' })
  .transform((value) => value === 'true');

const bookSearchSchema = z.strictObject({
  q: searchText,
  category: positiveIntParam(MAX_SMALLINT, 'Identifiant de catégorie invalide.').optional(),
  ...pagination,
});

// Variante réservée au bibliothécaire : elle peut inclure les livres retirés.
// Pourquoi deux schémas : sur la route publique, includeRetired reste un
// paramètre inconnu (400) ; un visiteur ne peut pas lister les livres retirés.
const librarianBookSearchSchema = bookSearchSchema.extend({ includeRetired: booleanParam.default(false) });

// Renvoie les critères au format attendu par le service du catalogue.
export function parseBookSearchQuery(query, { librarian = false } = {}) {
  const schema = librarian ? librarianBookSearchSchema : bookSearchSchema;
  const { q, category, page, pageSize, includeRetired = false } = parseOrThrow(
    schema,
    query,
    'Paramètres de recherche invalides.',
  );
  return { search: q, categoryId: category, page, pageSize, includeRetired };
}

const authorSearchSchema = z.strictObject({ q: searchText, ...pagination });

// GET /api/authors?q=&page=&pageSize=
export function parseAuthorSearchQuery(query) {
  const { q, page, pageSize } = parseOrThrow(authorSearchSchema, query, 'Paramètres de recherche invalides.');
  return { search: q, page, pageSize };
}

const bookDetailQuerySchema = z.strictObject({ includeRetired: booleanParam.optional() });

// GET /api/books/:isbn?includeRetired=true (bibliothécaire uniquement).
export function parseBookDetailQuery(query) {
  return parseOrThrow(bookDetailQuerySchema, query, 'Paramètres invalides.');
}

// GET /api/authors/:id : aucun paramètre de requête n'est prévu.
// Pourquoi les refuser plutôt que les ignorer : même règle que le reste du
// catalogue (paramètre inconnu → 400), qui signale tôt une faute d'appel.
const noQuerySchema = z.strictObject({});

export function parseNoQuery(query) {
  return parseOrThrow(noQuerySchema, query, 'Paramètres invalides.');
}
