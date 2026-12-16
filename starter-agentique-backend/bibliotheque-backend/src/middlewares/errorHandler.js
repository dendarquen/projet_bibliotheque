// Gestionnaires de fin de chaîne Express : route inconnue et erreurs.
//
// Pourquoi un seul endroit (docs/rules/architecture.md) : chaque erreur sort au
// format unique du contrat d'API { error: { code, message, fields? } }, et
// aucune trace de pile, requête SQL ou version ne fuit vers le client (A02/A10).

import { AppError } from '../errors.js';
import { describeError } from '../security/logger.js';

// Pourquoi une réponse JSON pour les routes inconnues : sans elle, Express
// renvoie une page HTML qui révèle le framework et casse le format attendu par
// le frontend.
export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ressource introuvable.' } });
}

// Erreurs levées par express.json() lors de la lecture du corps.
// Pourquoi les traiter à part : ce sont des fautes du client (JSON mal formé,
// corps trop gros), pas des pannes ; elles méritent un 400 explicite.
function bodyParserError(error) {
  if (error.type === 'entity.parse.failed') {
    return new AppError(400, 'VALIDATION_ERROR', "Le corps de la requête n'est pas un JSON valide.");
  }
  if (error.type === 'entity.too.large') {
    return new AppError(400, 'VALIDATION_ERROR', 'Le corps de la requête est trop volumineux.');
  }
  return null;
}

// Express reconnaît un gestionnaire d'erreurs à ses QUATRE paramètres : `next`
// doit rester dans la signature même s'il n'est pas utilisé.
export function errorHandler(error, req, res, next) {
  const known = error instanceof AppError ? error : bodyParserError(error);

  if (known) {
    const body = { code: known.code, message: known.message };
    if (known.fields) body.fields = known.fields;
    // Pourquoi après code/message : un champ supplémentaire ne peut pas les écraser.
    if (known.extra) Object.assign(body, known.extra, { code: known.code, message: known.message });
    res.status(known.status).json({ error: body });
    return;
  }

  // Erreur inattendue : détail dans le journal du serveur seulement (avec
  // l'identifiant de requête pour la retrouver), message neutre au client.
  // describeError écarte le « detail » PostgreSQL, qui peut contenir des valeurs.
  req.log?.error({ event: 'unexpected_error', error: describeError(error) });
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Une erreur inattendue est survenue.' } });
}
