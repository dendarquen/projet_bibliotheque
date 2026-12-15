// Application d'un schéma zod et traduction de ses erreurs au format du contrat.
//
// Pourquoi zod (validé le 2026-12-15) : chaque entrée est décrite par un schéma
// déclaratif, lisible d'un coup d'œil, au lieu de conditions écrites à la main
// et dispersées ; les mêmes schémas serviront aux corps de requête (jalon 3) et
// à la réponse d'OpenAI (jalon 6, A08).
// Pourquoi une fonction commune : toutes les routes refusent une entrée
// invalide de la même façon, avec { error: { code: 'VALIDATION_ERROR', fields } }.

import { AppError } from '../errors.js';

const UNKNOWN_FIELD_MESSAGE = 'Paramètre inconnu.';

// Une entrée par champ fautif (le premier problème suffit à l'utilisateur).
// Pourquoi ne jamais renvoyer la valeur reçue : elle pourrait contenir une
// donnée personnelle ou un contenu malveillant qu'on ne veut pas réfléchir.
function toFields(issues) {
  const fields = {};
  for (const issue of issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) fields[key] = UNKNOWN_FIELD_MESSAGE;
      continue;
    }
    const field = issue.path.length > 0 ? issue.path.join('.') : '_';
    fields[field] ??= issue.message;
  }
  return fields;
}

// Renvoie les données validées (et converties : nombres, valeurs par défaut),
// ou lève une AppError 400 que le gestionnaire central met en forme.
export function parseOrThrow(schema, input, message = 'Données invalides.') {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', message, toFields(result.error.issues));
  }
  return result.data;
}
