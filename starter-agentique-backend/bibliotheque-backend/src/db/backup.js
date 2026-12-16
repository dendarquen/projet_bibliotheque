// Sauvegarde et restauration CHIFFRÉES de la base (jalon 8, décision du
// 2026-12-16 : chiffrement par l'application).
//
// Format du fichier : « BIBSAUV1 » (8 octets) | IV (12 octets) |
// pg_dump au format « custom » chiffré en AES-256-GCM | étiquette GCM (16 octets).
// Pourquoi chiffrer dans l'application : la base contient des données
// personnelles ; une copie du fichier (clé USB, autre serveur, stockage en
// ligne) doit rester illisible sans BACKUP_ENCRYPTION_KEY. GCM détecte aussi
// toute modification du fichier.
// Pourquoi les identifiants passent par des variables d'environnement
// (PGPASSWORD…) et jamais en argument : la ligne de commande d'un processus
// est visible des autres utilisateurs de la machine.

import { spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';

const MAGIC = Buffer.from('BIBSAUV1');
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

// Variables libpq pour pg_dump / pg_restore, tirées de l'URL de connexion.
export function pgEnvFromUrl(url) {
  const parsed = new URL(url);
  return {
    PGHOST: parsed.hostname,
    PGPORT: parsed.port || '5432',
    PGUSER: decodeURIComponent(parsed.username),
    PGPASSWORD: decodeURIComponent(parsed.password),
    PGDATABASE: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
  };
}

// Emplacement d'un outil PostgreSQL : PG_BIN_DIR, sinon le PATH ; sous Windows,
// en dernier recours, la version la plus récente de « C:\Program Files\PostgreSQL ».
export function findPgTool(name, pgBinDir) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  if (pgBinDir) return join(pgBinDir, exe);
  if (process.platform === 'win32') {
    const root = 'C:\\Program Files\\PostgreSQL';
    if (existsSync(root)) {
      const versions = readdirSync(root).filter((entry) => /^\d+$/.test(entry)).sort((a, b) => Number(b) - Number(a));
      for (const version of versions) {
        const candidate = join(root, version, 'bin', exe);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return exe;
}

// Exécute un outil ; `input` (Buffer) est envoyé sur son entrée standard.
// Renvoie le processus pour brancher sa sortie, et une promesse de fin.
function run(tool, args, env) {
  const child = spawn(tool, args, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const done = new Promise((resolve, reject) => {
    child.on('error', (error) => reject(new Error(`Impossible de lancer ${tool} (${error.code}). Renseigner PG_BIN_DIR ?`)));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${tool} a échoué (code ${code}) : ${stderr.trim()}`))));
  });
  return { child, done };
}

// Crée le fichier chiffré `outFile`. Pourquoi un fichier temporaire renommé à
// la fin : une sauvegarde interrompue ne laisse jamais un fichier tronqué
// qu'on prendrait pour une sauvegarde valide.
export async function backupDatabase({ migrationUrl, backupKey, pgBinDir, outFile }) {
  const temporary = `${outFile}.partiel`;
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', backupKey, iv);
  // Mode 0o600 : lisible par le seul propriétaire du fichier (systèmes Unix).
  const output = createWriteStream(temporary, { mode: 0o600 });
  output.write(MAGIC);
  output.write(iv);
  // Pourquoi exclure les DONNÉES de la table session : restaurer des sessions
  // ressusciterait des connexions ; la structure, elle, est conservée.
  const { child, done } = run(findPgTool('pg_dump', pgBinDir),
    ['--format=custom', '--exclude-table-data=session', '--no-password'], pgEnvFromUrl(migrationUrl));
  try {
    await Promise.all([
      pipeline(child.stdout, cipher, output, { end: false }).then(() => new Promise((resolve, reject) => {
        output.end(cipher.getAuthTag(), (error) => (error ? reject(error) : resolve()));
      })),
      done,
    ]);
    renameSync(temporary, outFile);
  } catch (error) {
    output.destroy();
    rmSync(temporary, { force: true });
    throw error;
  }
}

// Déchiffre et VÉRIFIE tout le fichier avant d'en restaurer le moindre octet.
// Pourquoi en mémoire plutôt qu'en flux : avec GCM, l'authenticité n'est
// connue qu'à la fin ; restaurer au fil de l'eau injecterait dans la base des
// données peut-être falsifiées avant de s'en apercevoir.
export function decryptBackup(fileContent, backupKey) {
  if (fileContent.length < MAGIC.length + IV_LENGTH + TAG_LENGTH || !fileContent.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error("Ce fichier n'est pas une sauvegarde de la bibliothèque.");
  }
  const iv = fileContent.subarray(MAGIC.length, MAGIC.length + IV_LENGTH);
  const tag = fileContent.subarray(fileContent.length - TAG_LENGTH);
  const body = fileContent.subarray(MAGIC.length + IV_LENGTH, fileContent.length - TAG_LENGTH);
  const decipher = createDecipheriv('aes-256-gcm', backupKey, iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    throw new Error('Sauvegarde illisible : clé incorrecte ou fichier modifié.');
  }
}

// Restaure dans la base de DATABASE_MIGRATION_URL, qui doit exister (créée par
// `npm run db:roles`) et être VIDE. Pourquoi refuser une base non vide : une
// restauration ne doit jamais écraser des données par surprise.
export async function restoreDatabase({ migrationUrl, backupKey, pgBinDir, inFile }) {
  const dump = decryptBackup(readFileSync(inFile), backupKey);

  const db = new pg.Client({ connectionString: migrationUrl });
  await db.connect();
  try {
    const { rows: [row] } = await db.query(
      `SELECT count(*)::int AS n FROM pg_tables WHERE schemaname IN ('public', 'migration_history')`,
    );
    if (row.n > 0) throw new Error('La base cible n\'est pas vide : restauration refusée (créer une base neuve avec npm run db:roles).');
  } finally {
    await db.end();
  }

  const env = pgEnvFromUrl(migrationUrl);
  // --no-owner / --no-privileges : les objets appartiennent au rôle propriétaire
  // de la base cible ; les droits du rôle de l'API viennent de ses privilèges
  // par défaut (npm run db:roles). --single-transaction : tout ou rien.
  const { child, done } = run(findPgTool('pg_restore', pgBinDir), [
    '--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', '--no-password',
    `--dbname=${env.PGDATABASE}`,
  ], env);
  child.stdout.resume();
  child.stdin.end(dump);
  await done;
}
