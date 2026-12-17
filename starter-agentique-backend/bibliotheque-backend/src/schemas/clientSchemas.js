// Validation des fiches clients et des emprunts (F4, F5), avec zod.
//
// Pourquoi des objets stricts : un champ inattendu (« role », « id_compte »…)
// est refusé ; personne ne peut glisser une valeur que le formulaire ne prévoit
// pas (affectation de masse, A01/AB4). Les longueurs suivent la migration 001.
// Pourquoi ne jamais renvoyer la valeur reçue dans l'erreur : parseOrThrow ne
// renvoie que des messages ; un numéro national mal saisi n'est pas réfléchi.

import { z } from 'zod';
import { isValidNationalNumber } from '../domain/nationalNumber.js';
import { normalizeNationalNumber } from '../security/fieldCrypto.js';
import { isValidIsbn, normalizeIsbn } from '../domain/isbn.js';
import { parseOrThrow } from './validation.js';

function requiredText(max, label) {
  return z
    .string({ error: `${label} est obligatoire.` })
    .trim()
    .min(1, { error: `${label} est obligatoire.` })
    .max(max, { error: `${max} caractères au maximum.` });
}

// Messages au nom officiel « numéro de Registre national » : le même terme que
// les libellés de l'interface, pour que le bibliothécaire sache quel champ corriger.
const nationalNumberField = z
  .string({ error: 'Le numéro de Registre national est obligatoire.' })
  .max(20, { error: 'Numéro de Registre national invalide.' })
  .refine(isValidNationalNumber, { error: 'Numéro de Registre national invalide (11 chiffres, clé de contrôle incorrecte).' })
  // Stocké sans séparateurs : une seule forme, donc une seule empreinte.
  .transform(normalizeNationalNumber);

const clientFields = {
  lastName: requiredText(100, 'Le nom'),
  firstName: requiredText(100, 'Le prénom'),
  street: requiredText(150, 'La rue'),
  // Numéro de maison : commence par un chiffre (« 12 », « 5B », « 14/2 »).
  number: requiredText(10, 'Le numéro').pipe(z.string().regex(/^\d[\dA-Za-z/ -]*$/, { error: 'Numéro de maison invalide.' })),
  // Code postal belge : 4 chiffres, de 1000 à 9999.
  postalCode: z.string({ error: 'Le code postal est obligatoire.' }).trim().regex(/^[1-9]\d{3}$/, { error: 'Code postal belge à 4 chiffres attendu.' }),
  city: requiredText(100, 'La commune'),
  // Pourquoi en minuscules : l'unicité de l'e-mail ignore la casse (contrainte
  // client_mail_normalise) ; c'est aussi l'identifiant de connexion.
  email: z
    .string({ error: "L'adresse e-mail est obligatoire." })
    .trim()
    .toLowerCase()
    .max(254, { error: '254 caractères au maximum.' })
    .pipe(z.email({ error: 'Adresse e-mail invalide.' })),
};

const clientCreateSchema = z.strictObject({ nationalNumber: nationalNumberField, ...clientFields });
// PUT : tout remplacer, sauf le numéro national, facultatif. Pourquoi : il est
// masqué à l'écran ; l'exiger obligerait à le ressaisir à chaque modification.
// Fourni, il remplace l'ancien (correction d'une erreur de saisie).
const clientUpdateSchema = z.strictObject({ nationalNumber: nationalNumberField.optional(), ...clientFields });

export const parseClientCreate = (body) => parseOrThrow(clientCreateSchema, body);
export const parseClientUpdate = (body) => parseOrThrow(clientUpdateSchema, body);

// --- Paramètres de liste ------------------------------------------------------

function positiveIntParam(max) {
  const message = `Entier entre 1 et ${max} attendu.`;
  return z.string({ error: message }).regex(/^\d{1,6}$/, { error: message }).transform(Number)
    .pipe(z.number().int().min(1, { error: message }).max(max, { error: message }));
}

// Exportée : même pagination pour l'historique des recommandations (jalon 6).
export const pagination = {
  page: positiveIntParam(10_000).default(1),
  pageSize: positiveIntParam(100).default(20),
};

const clientSearchSchema = z.strictObject({
  q: z.string({ error: 'Une seule valeur texte est attendue.' }).max(100, { error: '100 caractères au maximum.' })
    .transform((text) => text.trim() || undefined).optional(),
  ...pagination,
});

export function parseClientSearchQuery(query) {
  const { q, page, pageSize } = parseOrThrow(clientSearchSchema, query, 'Paramètres de recherche invalides.');
  // Pourquoi détecter un numéro national complet : il est chiffré en base, la
  // recherche ne peut se faire que par égalité d'empreinte, jamais par « contient ».
  const nationalNumber = q && isValidNationalNumber(q) ? normalizeNationalNumber(q) : undefined;
  return { search: nationalNumber ? undefined : q, nationalNumber, page, pageSize };
}

const loanListSchema = z.strictObject({
  status: z.enum(['open', 'closed'], { error: 'open ou closed attendu.' }).optional(),
  clientId: z.uuid({ error: 'Identifiant de client invalide.' }).optional(),
  ...pagination,
});

export const parseLoanListQuery = (query) => parseOrThrow(loanListSchema, query, 'Paramètres invalides.');

// GET /api/me/loans : SEULEMENT la pagination. Pourquoi : l'identité vient de
// la session ; un paramètre clientId envoyé par un client est refusé (400),
// il ne peut pas lire les emprunts d'un autre (AB1, AB4).
const myLoansSchema = z.strictObject({ ...pagination, status: loanListSchema.shape.status });
export const parseMyLoansQuery = (query) => parseOrThrow(myLoansSchema, query, 'Paramètres invalides.');

// --- Corps des emprunts --------------------------------------------------------

// Date calendaire AAAA-MM-JJ réelle (z.iso.date refuse le 31 février).
// La comparaison à « aujourd'hui » est faite par le service, avec la date de
// la base, seule horloge commune à toutes les instances de l'API.
const isoDate = (label) => z.iso.date({ error: `${label} invalide (AAAA-MM-JJ attendu).` });

const loanCreateSchema = z.strictObject({
  isbn: z.string({ error: "L'ISBN est obligatoire." }).max(20, { error: 'ISBN invalide.' }).transform(normalizeIsbn)
    .refine(isValidIsbn, { error: 'ISBN invalide.' }),
  clientId: z.uuid({ error: 'Client obligatoire.' }),
  loanDate: isoDate("Date d'emprunt"),
  // Facultatif : sans lui, l'API choisit le premier exemplaire disponible.
  copyId: z.uuid({ error: "Identifiant d'exemplaire invalide." }).optional(),
});

const loanReturnSchema = z.strictObject({ returnDate: isoDate('Date de retour') });

export const parseLoanCreate = (body) => parseOrThrow(loanCreateSchema, body);
export const parseLoanReturn = (body) => parseOrThrow(loanReturnSchema, body);

