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

// Messages français par défaut, pour les contrôles dont le schéma ne donne pas
// de message propre (corps absent ou d'un mauvais type, borne sans texte…).
// Pourquoi : sans eux, zod renvoie ses textes anglais (« Invalid input:
// expected object, received undefined »), contraires à la règle « messages
// d'erreur génériques, en français » (audit OWASP 10.2) et qui décrivent le
// fonctionnement interne de la validation.
// Pourquoi à la validation plutôt que dans chaque schéma : zod n'utilise ces
// messages QUE si le schéma n'en fournit pas ; les messages précis déjà écrits
// pour chaque champ (« Adresse e-mail invalide. »…) restent prioritaires.
const DEFAULT_MESSAGES = {
  invalid_type: 'Valeur invalide.',
  too_small: 'Valeur trop courte ou trop petite.',
  too_big: 'Valeur trop longue ou trop grande.',
  invalid_format: 'Format invalide.',
  invalid_value: 'Valeur non autorisée.',
  not_multiple_of: 'Valeur non autorisée.',
};
const ROOT_MESSAGE = 'Corps de requête invalide : un objet JSON est attendu.';

export function defaultMessage(issue) {
  // Chemin vide : c'est l'entrée entière (le corps) qui n'a pas la bonne forme.
  if (issue.code === 'invalid_type' && (issue.path?.length ?? 0) === 0) return ROOT_MESSAGE;
  return DEFAULT_MESSAGES[issue.code] ?? 'Valeur invalide.';
}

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
  const result = schema.safeParse(input, { error: defaultMessage });
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', message, toFields(result.error.issues));
  }
  return result.data;
}
