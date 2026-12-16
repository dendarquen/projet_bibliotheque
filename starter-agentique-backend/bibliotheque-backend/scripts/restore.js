// Commande `npm run db:restore -- chemin/fichier.sauv` : restaure une
// sauvegarde chiffrée dans la base de DATABASE_MIGRATION_URL.
// Prérequis : base NEUVE créée par `npm run db:roles` (la restauration est
// refusée si la base contient déjà des tables). Ne pas lancer db:migrate
// avant : la sauvegarde contient déjà le schéma et l'historique des migrations.

import { resolve } from 'node:path';
import { loadBackupConfig } from '../src/config.js';
import { restoreDatabase } from '../src/db/backup.js';

const file = process.argv[2];

try {
  if (!file) throw new Error('Indiquer le fichier : npm run db:restore -- chemin/fichier.sauv');
  await restoreDatabase({ ...loadBackupConfig(), inFile: resolve(file) });
  console.log('Restauration terminée. Vérifier ensuite : npm run db:migrate (doit annoncer « déjà à jour »).');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
