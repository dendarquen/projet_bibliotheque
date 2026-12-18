// Commande `npm run db:purge` : supprime les données arrivées à échéance
// (voir src/db/purge.js).
//   npm run db:purge -- --dry-run   → affiche ce qui serait supprimé, sans rien toucher
//   npm run db:purge                → supprime réellement
//
// À planifier régulièrement (par exemple une fois par jour, tâche planifiée
// de l'hébergeur). Pourquoi le rôle propriétaire (DATABASE_MIGRATION_URL) :
// supprimer de l'historique est une opération de maintenance que le rôle de
// l'API n'a pas à faire. Seuls des nombres sont affichés, jamais de données.

import { loadMigrationConfig } from '../src/config.js';
import { purgeExpiredData } from '../src/db/purge.js';

const dryRun = process.argv.includes('--dry-run');

try {
  const { migrationUrl } = loadMigrationConfig();
  const { suggestions, wishlists, loans } = await purgeExpiredData({ connectionString: migrationUrl, dryRun });
  console.log(dryRun ? 'Simulation (rien n\'a été supprimé) :' : 'Purge effectuée :');
  console.log(`- suggestions de plus de 12 mois : ${suggestions}`);
  console.log(`- listes de souhaits de plus de 12 mois : ${wishlists}`);
  console.log(`- emprunts rendus depuis plus de 2 ans : ${loans}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
