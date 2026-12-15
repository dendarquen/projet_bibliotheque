// Applique les migrations SQL numérotées de src/db/migrations, dans l'ordre.
//
// Pourquoi un outil maison plutôt qu'une bibliothèque : le besoin se limite à
// « exécuter des fichiers SQL dans l'ordre, une seule fois » ; quelques dizaines
// de lignes avec `pg` évitent une dépendance de plus (A03, chaîne
// d'approvisionnement) et restent entièrement relisibles.

import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const MIGRATIONS_DIR = new URL('./migrations/', import.meta.url);

// Format imposé « 001_description.sql ». Pourquoi : l'ordre d'exécution est
// l'ordre lexical des noms ; un fichier mal nommé serait appliqué au mauvais
// moment, il est donc ignoré.
const MIGRATION_FILE_PATTERN = /^(\d{3})_[a-z0-9_]+\.sql$/;

// Clé arbitraire mais fixe du verrou consultatif. Pourquoi : si deux processus
// (deux déploiements, deux terminaux) migrent en même temps, le second attend
// au lieu d'appliquer la même migration en double.
const MIGRATION_LOCK_KEY = 4_271_903;

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

// Lit les fichiers de migration triés. Les fins de ligne sont normalisées avant
// le calcul de l'empreinte. Pourquoi : sous Windows, Git peut convertir LF en
// CRLF ; sans normalisation, un simple checkout ferait croire qu'une migration
// appliquée a été modifiée.
export async function loadMigrations(directory = MIGRATIONS_DIR) {
  const fileNames = (await readdir(directory))
    .filter((name) => MIGRATION_FILE_PATTERN.test(name))
    .sort();

  return Promise.all(
    fileNames.map(async (name) => {
      const sql = (await readFile(new URL(name, directory), 'utf8')).replace(/\r\n/g, '\n');
      return { version: name, sql, checksum: sha256(sql) };
    }),
  );
}

// Table de suivi : quelles migrations sont appliquées, avec leur empreinte.
// Pourquoi un schéma à part (migration_history) : le rôle applicatif reçoit des
// droits d'écriture sur les tables du schéma public (src/db/roles.js) ; s'il
// pouvait modifier l'historique, une injection SQL pourrait faire rejouer ou
// masquer une migration. Il n'a aucun droit sur ce schéma.
async function ensureHistoryTable(client) {
  await client.query('CREATE SCHEMA IF NOT EXISTS migration_history');
  await client.query(`
    CREATE TABLE IF NOT EXISTS migration_history.schema_migrations (
      version    VARCHAR(255) PRIMARY KEY,
      checksum   CHAR(64)     NOT NULL,
      applied_at TIMESTAMPTZ  NOT NULL DEFAULT now()
    )`);
}

// Pourquoi refuser une migration modifiée après application : la base réelle ne
// correspondrait plus au fichier, et une base neuve recevrait un schéma
// différent de la production. Une correction doit être une nouvelle migration.
function assertUnchanged(migration, appliedChecksum) {
  if (appliedChecksum !== migration.checksum) {
    throw new Error(
      `La migration ${migration.version} a été modifiée après son application. ` +
        'Créez une nouvelle migration au lieu de modifier un fichier existant.',
    );
  }
}

// Applique une migration et son enregistrement dans une même transaction.
// Pourquoi : soit le schéma ET l'historique changent, soit rien ; une erreur au
// milieu du fichier ne laisse jamais une base à moitié migrée.
async function applyMigration(client, migration) {
  await client.query('BEGIN');
  try {
    await client.query(migration.sql);
    await client.query('INSERT INTO migration_history.schema_migrations (version, checksum) VALUES ($1, $2)', [
      migration.version,
      migration.checksum,
    ]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw new Error(`Échec de la migration ${migration.version} : ${error.message}`, { cause: error });
  }
}

// Point d'entrée : renvoie la liste des versions appliquées lors de cet appel
// (vide si la base était déjà à jour, ce qui rend l'appel rejouable sans effet).
export async function runMigrations(connectionString, { directory, log = () => {} } = {}) {
  const migrations = await loadMigrations(directory);
  const client = new pg.Client({ connectionString });
  await client.connect();

  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await ensureHistoryTable(client);

    const { rows } = await client.query('SELECT version, checksum FROM migration_history.schema_migrations');
    const applied = new Map(rows.map((row) => [row.version, row.checksum.trim()]));

    const newlyApplied = [];
    for (const migration of migrations) {
      if (applied.has(migration.version)) {
        assertUnchanged(migration, applied.get(migration.version));
        continue;
      }
      await applyMigration(client, migration);
      log(`Migration appliquée : ${migration.version}`);
      newlyApplied.push(migration.version);
    }
    return newlyApplied;
  } finally {
    // Pourquoi dans finally : le verrou et la connexion sont libérés même en
    // cas d'échec, sinon les migrations suivantes resteraient bloquées.
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => {});
    await client.end();
  }
}
