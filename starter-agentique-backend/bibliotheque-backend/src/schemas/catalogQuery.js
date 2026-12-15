// Validation des paramètres de recherche du catalogue (GET /api/books).
//
// Pourquoi une liste blanche stricte : tout paramètre inconnu ou mal formé est
// refusé (400) au lieu d'être ignoré en silence ; une faute de frappe côté
// frontend se voit immédiatement, et rien d'inattendu n'atteint la base (A05).
// Pourquoi pas encore `zod` : cette dépendance (proposée dans
// docs/rules/architecture.md) n'est pas installée ; quelques règles simples
// suffisent ici. À migrer vers zod quand il sera validé et installé.

import { AppError } from '../errors.js';

const ALLOWED_PARAMS = new Set(['q', 'category', 'page', 'pageSize']);
const MAX_SEARCH_LENGTH = 100;
const MAX_PAGE_SIZE = 100; // Plafond du contrat d'API (AB14).
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE = 10_000;
const MAX_SMALLINT = 32_767; // Type de id_categorie.

// Entier strictement positif écrit uniquement en chiffres.
// Pourquoi pas Number() seul : Number(' 1e2 ') vaut 100 ; on n'accepte que la
// forme exacte attendue.
function parsePositiveInt(value, max) {
  if (typeof value !== 'string' || !/^\d{1,6}$/.test(value)) return undefined;
  const number = Number(value);
  return number >= 1 && number <= max ? number : undefined;
}

export function parseBookSearchQuery(query) {
  const fields = {};

  for (const name of Object.keys(query)) {
    if (!ALLOWED_PARAMS.has(name)) fields[name] = 'Paramètre inconnu.';
  }

  // Pourquoi refuser un tableau (?q=a&q=b) : Express le transmet tel quel, et il
  // n'a pas de sens pour une recherche ; l'accepter compliquerait chaque usage.
  let search;
  if (query.q !== undefined) {
    if (typeof query.q !== 'string') fields.q = 'Une seule valeur est attendue.';
    else if (query.q.length > MAX_SEARCH_LENGTH) fields.q = `${MAX_SEARCH_LENGTH} caractères au maximum.`;
    else search = query.q.trim() || undefined;
  }

  const categoryId = query.category === undefined ? undefined : parsePositiveInt(query.category, MAX_SMALLINT);
  if (query.category !== undefined && categoryId === undefined) fields.category = 'Identifiant de catégorie invalide.';

  const page = query.page === undefined ? 1 : parsePositiveInt(query.page, MAX_PAGE);
  if (page === undefined) fields.page = `Entier entre 1 et ${MAX_PAGE} attendu.`;

  const pageSize = query.pageSize === undefined ? DEFAULT_PAGE_SIZE : parsePositiveInt(query.pageSize, MAX_PAGE_SIZE);
  if (pageSize === undefined) fields.pageSize = `Entier entre 1 et ${MAX_PAGE_SIZE} attendu.`;

  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Paramètres de recherche invalides.', fields);
  }
  return { search, categoryId, page, pageSize };
}
