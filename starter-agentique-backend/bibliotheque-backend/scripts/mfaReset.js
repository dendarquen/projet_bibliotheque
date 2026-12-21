// Commande `npm run mfa:reset -- <e-mail du bibliothécaire>` : désactive la
// double authentification d'un compte bibliothécaire dont le téléphone est
// perdu (voir src/db/mfaReset.js). Le compte devra la réactiver à sa
// prochaine connexion.
//
// Pourquoi le rôle propriétaire (DATABASE_MIGRATION_URL) : c'est une
// opération d'administration du serveur, hors de portée de l'API.
// Aucune donnée n'est affichée, seulement le résultat.

import { loadMigrationConfig } from '../src/config.js';
import { resetLibrarianMfa } from '../src/db/mfaReset.js';

const email = process.argv[2];

try {
  if (!email) throw new Error('Usage : npm run mfa:reset -- <adresse e-mail du bibliothécaire>');
  const { migrationUrl } = loadMigrationConfig();
  const done = await resetLibrarianMfa({ connectionString: migrationUrl, email });
  console.log(done
    ? 'Double authentification désactivée : le bibliothécaire devra la réactiver à sa prochaine connexion.'
    : 'Aucun compte bibliothécaire avec cette adresse.');
  if (!done) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
