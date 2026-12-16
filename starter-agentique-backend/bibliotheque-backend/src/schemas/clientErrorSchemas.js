// Validation du rapport d'erreur envoyé par le frontend (contrat : Remontée
// d'erreurs du frontend). Pourquoi strict : seuls les trois champs prévus sont
// acceptés ; un champ en plus (données de formulaire, état de l'écran…) est
// refusé au lieu d'être journalisé (AB16).

import { z } from 'zod';
import { parseOrThrow } from './validation.js';

const clientErrorSchema = z.strictObject({
  message: z.string().trim().min(1).max(500),
  // Chemin seul : ni domaine, ni paramètres (?…), ni fragment (#…), qui
  // peuvent contenir une recherche ou un identifiant.
  page: z.string().max(200).regex(/^\/[A-Za-z0-9/_.%~-]*$/, { error: 'Chemin sans paramètres attendu.' }),
  timestamp: z.iso.datetime({ offset: true }),
});

export const parseClientError = (body) => parseOrThrow(clientErrorSchema, body ?? {}, "Rapport d'erreur invalide.");
