// Base PostgreSQL jetable pour les tests d'intégration.
//
// Comment : crée une base VIDE et ses deux rôles (noms et mots de passe
// aléatoires) sur le serveur de TEST_DATABASE_ADMIN_URL, applique les
// migrations, puis supprime le tout à la fin.
// Pourquoi des noms aléatoires : les fichiers de tests tournent en parallèle ;
// chacun a sa propre base, sans interférence ni dépendance à l'ordre.
// Pourquoi passer par setupDatabaseRoles et runMigrations : les tests
// valident ainsi exactement la procédure utilisée en vrai.

import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { loadTestDatabaseConfig } from '../../src/config.js';
import { runMigrations } from '../../src/db/migrator.js';
import { setupDatabaseRoles } from '../../src/db/roles.js';

export const testDatabaseConfig = loadTestDatabaseConfig();
export const skipWithoutDatabase = testDatabaseConfig
  ? false
  : 'TEST_DATABASE_ADMIN_URL absente : tests de base ignorés';

function urlFor(user, password, database) {
  const url = new URL(testDatabaseConfig.adminUrl);
  url.username = user;
  url.password = password;
  url.pathname = `/${database}`;
  return url.toString();
}

// `migrate: false` : base et rôles créés mais base VIDE (cible d'une
// restauration de sauvegarde, jalon 8).
export async function createTempDatabase({ migrate = true } = {}) {
  const suffix = randomBytes(4).toString('hex');
  const names = { database: `bib_test_${suffix}`, owner: `bib_test_owner_${suffix}`, app: `bib_test_app_${suffix}` };
  const ownerUrl = urlFor(names.owner, randomBytes(16).toString('hex'), names.database);
  const appUrl = urlFor(names.app, randomBytes(16).toString('hex'), names.database);

  await setupDatabaseRoles({ adminUrl: testDatabaseConfig.adminUrl, ownerUrl, appUrl });
  const applied = migrate ? await runMigrations(ownerUrl) : [];

  async function drop() {
    const admin = new pg.Client({ connectionString: testDatabaseConfig.adminUrl });
    await admin.connect();
    try {
      // WITH (FORCE) : ferme les connexions restées ouvertes par un test en échec.
      await admin.query(`DROP DATABASE IF EXISTS ${admin.escapeIdentifier(names.database)} WITH (FORCE)`);
      await admin.query(`DROP ROLE IF EXISTS ${admin.escapeIdentifier(names.app)}`);
      await admin.query(`DROP ROLE IF EXISTS ${admin.escapeIdentifier(names.owner)}`);
    } finally {
      await admin.end();
    }
  }

  return { ownerUrl, appUrl, applied, drop };
}

// Clé de chiffrement et mot de passe de seed propres aux tests, générés à
// chaque exécution : aucun secret réel n'est nécessaire ni utilisé.
export function createTestSeedSecrets() {
  return { encryptionKey: randomBytes(32), accountPassword: randomBytes(12).toString('hex') };
}
