// Tests de la sauvegarde / restauration chiffrées (jalon 8).
//
// Comment : base jetable remplie par le seed → sauvegarde → restauration dans
// une seconde base jetable VIDE → comparaison des comptes de lignes.
// Pourquoi tester aussi les fichiers abîmés et la mauvaise clé : la promesse
// du chiffrement GCM est de refuser tout fichier modifié AVANT d'écrire en base.
// Ignoré si pg_dump est introuvable (PG_BIN_DIR ou PATH).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { backupDatabase, decryptBackup, findPgTool, restoreDatabase } from '../src/db/backup.js';
import { CLIENTS } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase } from './helpers/tempDatabase.js';

const pgBinDir = process.env.PG_BIN_DIR || null;
const pgDumpMissing = spawnSync(findPgTool('pg_dump', pgBinDir), ['--version']).status !== 0;
const skip = skipWithoutDatabase || (pgDumpMissing && 'pg_dump introuvable : tests de sauvegarde ignorés');

const TABLES = ['client', 'compte', 'livre', 'auteur', 'ecrit', 'categorie', 'exemplaire', 'emprunt', 'concerne', 'suggestions', 'associer', 'migration_history.schema_migrations'];

async function counts(url) {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const result = {};
    for (const table of TABLES) {
      // Table absente → null (comparaison stricte quand même pertinente).
      result[table] = await db.query(`SELECT count(*)::int AS n FROM ${table}`).then((r) => r.rows[0].n, () => null);
    }
    return result;
  } finally {
    await db.end();
  }
}

describe('Sauvegarde chiffrée (npm run db:backup / db:restore)', { skip }, () => {
  let source;
  let target;
  let folder;
  let file;
  const backupKey = randomBytes(32);

  before(async () => {
    source = await createTempDatabase();
    await seedDatabase({ connectionString: source.ownerUrl, ...createTestSeedSecrets() });
    folder = mkdtempSync(join(tmpdir(), 'bib-sauv-'));
    file = join(folder, 'test.sauv');
    await backupDatabase({ migrationUrl: source.ownerUrl, backupKey, pgBinDir, outFile: file });
  });

  after(async () => {
    if (folder) rmSync(folder, { recursive: true, force: true });
    await target?.drop();
    await source?.drop();
  });

  it('le fichier ne contient aucune donnée en clair', () => {
    const content = readFileSync(file);
    assert.equal(content.subarray(0, 8).toString(), 'BIBSAUV1');
    // Ni e-mail fictif, ni signature « PGDMP » du format pg_dump custom.
    assert.equal(content.includes(Buffer.from(CLIENTS.chloe.email)), false);
    assert.equal(content.includes(Buffer.from('PGDMP')), false);
    if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0);
  });

  it('refuse une mauvaise clé et un fichier modifié', () => {
    const content = readFileSync(file);
    assert.throws(() => decryptBackup(content, randomBytes(32)), /clé incorrecte ou fichier modifié/);
    const tampered = Buffer.from(content);
    tampered[tampered.length >> 1] ^= 0x01;
    assert.throws(() => decryptBackup(tampered, backupKey), /clé incorrecte ou fichier modifié/);
    assert.throws(() => decryptBackup(Buffer.from('pas une sauvegarde'), backupKey), /pas une sauvegarde/);
  });

  it('refuse de restaurer dans une base non vide', async () => {
    await assert.rejects(
      restoreDatabase({ migrationUrl: source.ownerUrl, backupKey, pgBinDir, inFile: file }),
      /n'est pas vide/,
    );
  });

  it('un fichier modifié est refusé sans rien écrire dans la base cible', async () => {
    target = await createTempDatabase({ migrate: false });
    const tamperedFile = join(folder, 'abime.sauv');
    const tampered = readFileSync(file);
    tampered[100] ^= 0x01;
    writeFileSync(tamperedFile, tampered);
    await assert.rejects(restoreDatabase({ migrationUrl: target.ownerUrl, backupKey, pgBinDir, inFile: tamperedFile }));
    assert.equal((await counts(target.ownerUrl)).client, null);
  });

  it('aller-retour : la base restaurée a les mêmes lignes, et l\'API peut la lire', async () => {
    await restoreDatabase({ migrationUrl: target.ownerUrl, backupKey, pgBinDir, inFile: file });
    const before = await counts(source.ownerUrl);
    assert.ok(before.client > 0);
    assert.deepEqual(await counts(target.ownerUrl), before);

    // Pourquoi tester le rôle de l'API : --no-privileges ne recopie pas les
    // GRANT ; ce sont les privilèges par défaut de db:roles qui doivent jouer.
    const app = new pg.Client({ connectionString: target.appUrl });
    await app.connect();
    try {
      const { rows } = await app.query('SELECT count(*)::int AS n FROM livre');
      assert.equal(rows[0].n, before.livre);
    } finally {
      await app.end();
    }
  });
});
