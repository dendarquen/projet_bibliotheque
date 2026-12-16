// Commande `npm run db:backup` : sauvegarde CHIFFRÉE de la base (src/db/backup.js).
//   npm run db:backup                         → sauvegardes/bibliotheque-AAAAMMJJ-HHMMSS.sauv
//   npm run db:backup -- chemin/fichier.sauv  → fichier choisi
// À planifier chez l'hébergeur (par exemple chaque nuit), et à copier hors du
// serveur. La clé BACKUP_ENCRYPTION_KEY doit être conservée À PART : sans
// elle, la sauvegarde est inutilisable.

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { loadBackupConfig } from '../src/config.js';
import { backupDatabase } from '../src/db/backup.js';

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const outFile = resolve(process.argv[2] ?? `sauvegardes/bibliotheque-${stamp}.sauv`);

try {
  const config = loadBackupConfig();
  mkdirSync(dirname(outFile), { recursive: true });
  await backupDatabase({ ...config, outFile });
  console.log(`Sauvegarde chiffrée écrite : ${outFile}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
