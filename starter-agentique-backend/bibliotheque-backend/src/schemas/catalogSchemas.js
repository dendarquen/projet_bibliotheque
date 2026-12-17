// Validation des corps de requête et des paramètres d'URL de la gestion du
// catalogue (F3, réservée au bibliothécaire).
//
// Pourquoi des objets stricts : un champ en trop (« retire », « id »…) est
// refusé au lieu d'être ignoré ; personne ne peut glisser une colonne que le
// formulaire ne prévoit pas (affectation de masse, A01/A05).
// Pourquoi trim() puis min(1) : un nom fait d'espaces serait invisible dans les
// listes ; les contraintes CHECK de la base le refuseraient aussi, mais avec un
// 500 au lieu d'un message clair sur le bon champ.
// Les longueurs maximales suivent les colonnes de la migration 001.

import { z } from 'zod';
import { isValidIsbn, normalizeIsbn } from '../domain/isbn.js';
import { parseOrThrow } from './validation.js';

function requiredText(max, label) {
  return z
    .string({ error: `${label} est obligatoire.` })
    .trim()
    .min(1, { error: `${label} est obligatoire.` })
    .max(max, { error: `${max} caractères au maximum.` });
}

// ISBN saisi avec ou sans tirets ; renvoyé normalisé (forme stockée en base).
const isbnField = z
  .string({ error: "L'ISBN est obligatoire." })
  .max(20, { error: 'ISBN invalide.' })
  .transform(normalizeIsbn)
  .refine(isValidIsbn, { error: 'ISBN invalide : 10 ou 13 chiffres avec une clé de contrôle correcte.' });

const categoryIdField = z
  .number({ error: 'Catégorie obligatoire.' })
  .int({ error: 'Catégorie invalide.' })
  .min(1, { error: 'Catégorie invalide.' })
  .max(32_767, { error: 'Catégorie invalide.' });

// Pourquoi plafonner à 20 et refuser les doublons : un livre n'a jamais autant
// d'auteurs ; une liste énorme ou répétée ne sert qu'à surcharger la base (A06).
const authorIdsField = z
  .array(z.uuid({ error: "Identifiant d'auteur invalide." }), { error: "Liste d'auteurs attendue." })
  .max(20, { error: '20 auteurs au maximum.' })
  .refine((ids) => new Set(ids).size === ids.length, { error: 'Un auteur est cité deux fois.' });

// Texte long facultatif (résumé d'un livre, style d'un auteur) : null ou
// chaîne vide = « pas de texte » (stocké NULL).
// Pourquoi refuser les caractères de contrôle (sauf retour à la ligne et
// tabulation) : invisibles à l'écran, ils pourraient masquer ou altérer le
// texte affiché ; ces textes ne sont de toute façon rendus qu'en texte brut.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
function optionalLongText(max) {
  return z
    .string({ error: 'Texte attendu.' })
    .trim()
    .max(max, { error: `${max} caractères au maximum.` })
    .refine((text) => !CONTROL_CHARS.test(text), { error: 'Caractère non autorisé.' })
    .transform((text) => (text === '' ? null : text))
    .nullable();
}
const summaryField = optionalLongText(1000);

const bookFields = {
  title: requiredText(255, 'Le titre'),
  categoryId: categoryIdField,
  authorIds: authorIdsField,
  // Pourquoi optional : les clients écrits avant le résumé ne l'envoient pas.
  // En création, absent = pas de résumé ; en modification, absent = résumé
  // inchangé (un ancien client ne doit pas l'effacer sans le savoir).
  summary: summaryField.optional(),
};

// Pourquoi l'ISBN n'est pas modifiable (absent du PUT) : c'est la clé du livre,
// référencée par les exemplaires, emprunts et suggestions ; un ISBN erroné se
// corrige en supprimant le livre (s'il n'a jamais servi) puis en le recréant.
// Création : le livre arrive avec ses premiers exemplaires (numérotés 1 à N,
// même maison d'édition). Pourquoi au moins 1 : un livre sans exemplaire
// serait au catalogue sans pouvoir jamais être emprunté (décision du
// 2026-12-17). Pourquoi 50 au plus : borne réaliste pour une bibliothèque,
// qui empêche une requête de créer des milliers de lignes d'un coup (A06).
const copyCountField = z
  .number({ error: "Nombre d'exemplaires obligatoire." })
  .int({ error: 'Nombre entier attendu.' })
  .min(1, { error: 'Entre 1 et 50 exemplaires.' })
  .max(50, { error: 'Entre 1 et 50 exemplaires.' });

const bookCreateSchema = z.strictObject({
  isbn: isbnField,
  ...bookFields,
  copyCount: copyCountField,
  publisher: requiredText(100, "La maison d'édition"),
});
const bookUpdateSchema = z.strictObject({
  ...bookFields,
  retired: z.boolean({ error: 'true ou false attendu.' }),
});

const authorSchema = z.strictObject({
  lastName: requiredText(100, 'Le nom'),
  // Prénom facultatif (pseudonymes, auteurs collectifs) mais jamais absent :
  // une chaîne vide est stockée, comme l'exige la colonne NOT NULL.
  firstName: z.string({ error: 'Texte attendu.' }).trim().max(100, { error: '100 caractères au maximum.' }).default(''),
  // Facultatif, même logique que le résumé d'un livre : en création, absent =
  // pas de description ; en modification, absent = description inchangée.
  writingStyle: optionalLongText(500).optional(),
});

const categorySchema = z.strictObject({ name: requiredText(50, 'Le nom') });

const copySchema = z.strictObject({
  copyNumber: z
    .number({ error: "Numéro d'exemplaire obligatoire." })
    .int({ error: 'Nombre entier attendu.' })
    .min(1, { error: 'Entier entre 1 et 999999 attendu.' })
    .max(999_999, { error: 'Entier entre 1 et 999999 attendu.' }),
  publisher: requiredText(100, "La maison d'édition"),
});

export const parseBookCreate = (body) => parseOrThrow(bookCreateSchema, body);
export const parseBookUpdate = (body) => parseOrThrow(bookUpdateSchema, body);
export const parseAuthor = (body) => parseOrThrow(authorSchema, body);
export const parseCategory = (body) => parseOrThrow(categorySchema, body);
export const parseCopy = (body) => parseOrThrow(copySchema, body);

// --- Paramètres d'URL -------------------------------------------------------
// Pourquoi les valider : un identifiant mal formé ne doit pas atteindre la base
// (PostgreSQL lèverait une erreur de type, donc un 500). Il reçoit 404 : pour
// l'utilisateur, « cet identifiant ne désigne rien » est la réponse exacte.

export function parseIsbnParam(raw) {
  const isbn = normalizeIsbn(raw);
  return isbn.length <= 13 && isValidIsbn(isbn) ? isbn : null;
}

export function parseUuidParam(raw) {
  return z.uuid().safeParse(raw).success ? raw.toLowerCase() : null;
}

export function parseSmallIntParam(raw) {
  return /^\d{1,5}$/.test(raw) && Number(raw) >= 1 && Number(raw) <= 32_767 ? Number(raw) : null;
}
