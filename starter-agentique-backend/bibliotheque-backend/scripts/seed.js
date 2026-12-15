// Commande `npm run db:seed` : remplit la base avec les données FICTIVES.
//   npm run db:seed              → ajoute ce qui manque (relançable sans doublon)
//   npm run db:seed -- --reset   → vide les tables métier puis régénère tout
//
// Pourquoi après `npm run db:migrate` seulement : les données sont générées
// après la création et la validation du schéma, jamais avant (règle 3 du planning).

import { loadSeedConfig } from '../src/config.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';

const reset = process.argv.includes('--reset');

try {
  const { migrationUrl, encryptionKey, accountPassword } = loadSeedConfig();
  const counts = await seedDatabase({ connectionString: migrationUrl, encryptionKey, accountPassword, reset });
  console.log(reset ? 'Base remise à zéro puis remplie.' : 'Données fictives ajoutées (existant conservé).');
  console.table(counts);
  // Pourquoi rappeler le nom de la variable et non le mot de passe : il ne doit
  // jamais apparaître dans un terminal ou un journal.
  console.log('Comptes de test : *@example.test, mot de passe = SEED_ACCOUNT_PASSWORD du .env racine.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
