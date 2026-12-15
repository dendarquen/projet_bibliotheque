// Commande `npm run db:migrate` : applique les migrations en attente.
//
// Pourquoi avec DATABASE_MIGRATION_URL (rôle propriétaire) et non DATABASE_URL :
// seul ce rôle a le droit de modifier le schéma ; l'API ne l'a pas.
// Rejouable sans risque : une base à jour n'est pas modifiée.

import { loadMigrationConfig } from '../src/config.js';
import { runMigrations } from '../src/db/migrator.js';

try {
  const { migrationUrl } = loadMigrationConfig();
  const applied = await runMigrations(migrationUrl, { log: console.log });
  console.log(applied.length === 0 ? 'Base déjà à jour.' : `${applied.length} migration(s) appliquée(s).`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
