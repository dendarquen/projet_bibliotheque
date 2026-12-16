// Validation des requêtes de recommandations (F6).
//
// Pourquoi des schémas stricts même pour un corps « vide » : l'identité du
// client vient UNIQUEMENT de la session ; un champ clientId (ou tout autre)
// glissé dans la requête est refusé (400) au lieu d'être ignoré en silence,
// ce qui rend la tentative visible (AB4).

import { z } from 'zod';
import { pagination } from './clientSchemas.js';
import { parseOrThrow } from './validation.js';

const empty = z.strictObject({});

// Express 5 laisse req.body à undefined quand la requête n'a pas de corps.
export const parseEmptyBody = (body) => parseOrThrow(empty, body ?? {}, 'Cette demande ne prend aucun paramètre.');
export const parseEmptyQuery = (query) => parseOrThrow(empty, query, 'Cette demande ne prend aucun paramètre.');

const historySchema = z.strictObject(pagination);
export const parseRecommendationHistoryQuery = (query) => parseOrThrow(historySchema, query, 'Paramètres invalides.');
