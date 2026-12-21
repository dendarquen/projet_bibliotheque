// Lecture et validation des variables d'environnement.
//
// Pourquoi un module unique (docs/rules/architecture.md) : c'est le seul endroit
// qui lit process.env. On sait ainsi exactement quels secrets l'application
// utilise, et une variable absente ou invalide arrête le démarrage avec un
// message clair, au lieu de provoquer une panne plus tard (ou pire, un mode
// dégradé non sécurisé : échec sûr, A10).
//
// Les variables viennent du fichier .env unique à la racine du dépôt, chargé par
// Node (`--env-file-if-exists=../../.env` dans package.json) ; aucun secret n'est
// écrit dans le code.
//
// OPENAI_* reste facultatif (voir readOpenAi) : sans clé, les recommandations
// répondent 503 au lieu d'appeler OpenAI.

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const NODE_ENVIRONMENTS = ['development', 'test', 'production'];

// Erreur dédiée : le démarrage l'affiche telle quelle. Pourquoi ne jamais
// afficher la VALEUR fautive : ce pourrait être un mot de passe.
export class ConfigError extends Error {
  constructor(problems) {
    super(`Configuration invalide :\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
  }
}

function readPostgresUrl(env, name, problems) {
  const value = env[name];
  if (!value) {
    problems.push(`${name} est obligatoire.`);
    return undefined;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
      problems.push(`${name} doit commencer par postgres:// ou postgresql://.`);
    }
  } catch {
    problems.push(`${name} n'est pas une URL valide.`);
  }
  return value;
}

function readNodeEnv(env, problems) {
  const value = env.NODE_ENV ?? 'development';
  if (!NODE_ENVIRONMENTS.includes(value)) {
    problems.push(`NODE_ENV doit valoir ${NODE_ENVIRONMENTS.join(', ')}.`);
  }
  return value;
}

function readPort(env, problems) {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push('PORT doit être un entier entre 1 et 65535.');
  }
  return port;
}

// Pourquoi exiger une origine exacte (schéma + hôte + port, sans chemin) : elle
// servira à la liste blanche CORS et à la vérification de l'en-tête Origin
// contre le CSRF (ADR-004) ; une valeur approximative ouvrirait l'API à
// d'autres sites.
function readFrontendOrigin(env, problems) {
  const value = env.FRONTEND_ORIGIN;
  if (!value) {
    problems.push('FRONTEND_ORIGIN est obligatoire.');
    return undefined;
  }
  try {
    const url = new URL(value);
    if (url.origin !== value) {
      problems.push('FRONTEND_ORIGIN doit être une origine exacte, sans chemin ni barre finale (ex. http://localhost:5173).');
    }
  } catch {
    problems.push("FRONTEND_ORIGIN n'est pas une URL valide.");
  }
  return value;
}

// Clé de chiffrement des données personnelles (32 octets encodés en base64).
// Pourquoi vérifier la longueur exacte : AES-256 exige 32 octets ; une clé plus
// courte (copier-coller tronqué) affaiblirait le chiffrement ou le ferait échouer
// plus tard, au moment d'enregistrer un client.
function readEncryptionKey(env, problems) {
  const value = env.DATA_ENCRYPTION_KEY;
  if (!value) {
    problems.push('DATA_ENCRYPTION_KEY est obligatoire (32 octets encodés en base64).');
    return undefined;
  }
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64') !== value) {
    problems.push('DATA_ENCRYPTION_KEY doit être exactement 32 octets encodés en base64.');
    return undefined;
  }
  return key;
}

// Secret de signature du cookie de session (ADR-004).
// Pourquoi 32 caractères minimum : un secret court se devine hors ligne à
// partir d'un cookie intercepté, ce qui permettrait de forger des sessions.
function readSessionSecret(env, problems) {
  const value = env.SESSION_SECRET;
  if (!value || value.length < 32) {
    problems.push('SESSION_SECRET est obligatoire et doit compter au moins 32 caractères aléatoires.');
  }
  return value;
}

// Niveau de journalisation. « silent » sert aux tests automatisés.
const LOG_LEVELS = ['error', 'warn', 'info', 'silent'];
function readLogLevel(env, problems) {
  const value = env.LOG_LEVEL || 'info';
  if (!LOG_LEVELS.includes(value)) problems.push(`LOG_LEVEL doit valoir ${LOG_LEVELS.join(', ')}.`);
  return value;
}

// Nombre de proxys de confiance devant l'API (0 en développement).
// Pourquoi : derrière un proxy HTTPS, Express doit savoir combien de sauts
// croire pour connaître la vraie IP du client (limitation par IP) et savoir que
// la connexion d'origine était chiffrée (cookie Secure). Faire confiance à
// tous les en-têtes permettrait à un attaquant de falsifier son IP.
function readTrustProxy(env, problems) {
  const value = Number(env.TRUST_PROXY ?? 0);
  if (!Number.isInteger(value) || value < 0 || value > 5) {
    problems.push('TRUST_PROXY doit être un entier entre 0 et 5.');
  }
  return value;
}

// Configuration OpenAI (jalon 6, ADR-005). FACULTATIVE : sans clé, l'API
// démarre et toute demande de recommandation reçoit 503 AI_UNAVAILABLE.
// Pourquoi facultative : aucun appel réel n'est autorisé avant la validation
// RGPD ; exiger la clé pousserait à y mettre une fausse valeur.
// Pourquoi le modèle devient obligatoire avec une clé : pas de modèle choisi
// en silence par le code (coût et traitement des données en dépendent).
// Pourquoi borner le délai : un appel bloqué ne doit pas retenir la requête du
// client (et une connexion) indéfiniment ; trop court, il échouerait toujours.
function readOpenAi(env, problems) {
  const apiKey = env.OPENAI_API_KEY || null;
  const model = env.OPENAI_MODEL || null;
  const timeoutMs = Number(env.OPENAI_TIMEOUT_MS || 20_000);
  if (apiKey && !model) problems.push('OPENAI_MODEL est obligatoire lorsque OPENAI_API_KEY est renseignée.');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 60_000) {
    problems.push('OPENAI_TIMEOUT_MS doit être un entier entre 1000 et 60000 (millisecondes).');
  }
  return Object.freeze({ apiKey, model, timeoutMs });
}

// Dossier du build du frontend (jalon 8, décision du 2026-12-16 : l'API sert
// l'interface en production). FACULTATIF : absent, l'API ne sert que /api
// (développement : Vite sert l'interface). Pourquoi vérifier index.html dès le
// démarrage : un chemin erroné donnerait sinon un site vide sans message.
function readFrontendDist(env, problems) {
  const value = env.FRONTEND_DIST_DIR;
  if (!value) return null;
  const dir = resolve(value);
  if (!existsSync(join(dir, 'index.html'))) {
    problems.push("FRONTEND_DIST_DIR doit désigner le dossier du build du frontend (contenant index.html).");
  }
  return dir;
}

// Règles propres à la production (décision du 2026-12-16 : refuser de démarrer).
// Pourquoi HTTPS obligatoire : en production le cookie de session est Secure ;
// servi en HTTP, il ne serait jamais renvoyé et le trafic circulerait en clair.
// Pourquoi interdire LOG_LEVEL=silent : le journal de sécurité (A09 : échecs de
// connexion, accès refusés) ne doit jamais être coupé en production.
function checkProduction(config, problems) {
  if (config.nodeEnv !== 'production') return;
  if (config.frontendOrigin && !config.frontendOrigin.startsWith('https://')) {
    problems.push('En production, FRONTEND_ORIGIN doit être une origine HTTPS.');
  }
  if (config.logLevel === 'silent') {
    problems.push('En production, LOG_LEVEL ne peut pas valoir silent (journal de sécurité obligatoire).');
  }
}

function throwIfProblems(problems) {
  if (problems.length > 0) throw new ConfigError(problems);
}

// Configuration de l'API. `env` est injectable pour les tests.
export function loadAppConfig(env = process.env) {
  const problems = [];
  const config = {
    nodeEnv: readNodeEnv(env, problems),
    port: readPort(env, problems),
    frontendOrigin: readFrontendOrigin(env, problems),
    databaseUrl: readPostgresUrl(env, 'DATABASE_URL', problems),
    sessionSecret: readSessionSecret(env, problems),
    logLevel: readLogLevel(env, problems),
    trustProxy: readTrustProxy(env, problems),
    // Clé de chiffrement du numéro national (jalon 5, ADR-006). Pourquoi
    // obligatoire au démarrage : sans elle, créer ou afficher un client
    // échouerait plus tard, au milieu d'une requête ; mieux vaut refuser de
    // démarrer (échec sûr, A10).
    dataEncryptionKey: readEncryptionKey(env, problems),
    openai: readOpenAi(env, problems),
    frontendDistDir: readFrontendDist(env, problems),
  };
  checkProduction(config, problems);
  throwIfProblems(problems);
  // Pourquoi figer l'objet : la configuration ne doit pas être modifiée en cours
  // d'exécution par un module distrait.
  return Object.freeze(config);
}

// Configuration des migrations : seul le rôle propriétaire du schéma est requis.
export function loadMigrationConfig(env = process.env) {
  const problems = [];
  const config = { migrationUrl: readPostgresUrl(env, 'DATABASE_MIGRATION_URL', problems) };
  throwIfProblems(problems);
  return Object.freeze(config);
}

// Configuration de la mise en place des rôles : les trois connexions.
export function loadRolesConfig(env = process.env) {
  const problems = [];
  const config = {
    adminUrl: readPostgresUrl(env, 'DATABASE_ADMIN_URL', problems),
    ownerUrl: readPostgresUrl(env, 'DATABASE_MIGRATION_URL', problems),
    appUrl: readPostgresUrl(env, 'DATABASE_URL', problems),
  };
  throwIfProblems(problems);
  return Object.freeze(config);
}

// Configuration du générateur de données fictives (`npm run db:seed`).
// Pourquoi le rôle propriétaire : la remise à zéro (TRUNCATE) est une opération
// de maintenance que le rôle applicatif de l'API n'a volontairement pas le droit
// de faire.
// Pourquoi refuser la production : le seed peut vider toutes les tables et crée
// des comptes au mot de passe connu ; il ne doit jamais toucher des données réelles.
export function loadSeedConfig(env = process.env) {
  const problems = [];
  const nodeEnv = readNodeEnv(env, problems);
  if (nodeEnv === 'production') {
    problems.push('Le générateur de données fictives est interdit lorsque NODE_ENV=production.');
  }
  const accountPassword = env.SEED_ACCOUNT_PASSWORD;
  // Pourquoi 12 caractères minimum : même fictifs, ces comptes ouvrent une
  // session sur l'application ; un mot de passe trivial serait deviné.
  if (!accountPassword || accountPassword.length < 12) {
    problems.push('SEED_ACCOUNT_PASSWORD est obligatoire et doit compter au moins 12 caractères.');
  }
  const config = {
    migrationUrl: readPostgresUrl(env, 'DATABASE_MIGRATION_URL', problems),
    encryptionKey: readEncryptionKey(env, problems),
    accountPassword,
  };
  throwIfProblems(problems);
  return Object.freeze(config);
}

// Configuration OpenAI seule (script d'essai `npm run ai:probe`, audit 11.3).
// Pourquoi séparée de loadAppConfig : l'essai n'a besoin ni de la base ni des
// autres secrets ; il ne doit pas les charger.
export function loadOpenAiConfig(env = process.env) {
  const problems = [];
  const openai = readOpenAi(env, problems);
  throwIfProblems(problems);
  return openai;
}

// Configuration des tests d'intégration de la base. Facultative : sans elle,
// ces tests sont ignorés (et le signalent) au lieu d'échouer sur un poste sans
// PostgreSQL. Pourquoi une variable distincte : les tests créent et suppriment
// des bases et des rôles ; ils ne doivent jamais viser la base de développement.
export function loadTestDatabaseConfig(env = process.env) {
  const adminUrl = env.TEST_DATABASE_ADMIN_URL;
  if (!adminUrl) return null;
  const problems = [];
  readPostgresUrl(env, 'TEST_DATABASE_ADMIN_URL', problems);
  throwIfProblems(problems);
  return Object.freeze({ adminUrl });
}

// Configuration des sauvegardes (`npm run db:backup` / `db:restore`, jalon 8).
// Pourquoi une clé DISTINCTE de DATA_ENCRYPTION_KEY : une sauvegarde volée ne
// doit pas être lisible avec la clé des numéros nationaux, et inversement ;
// chacune peut être changée sans toucher à l'autre.
// Pourquoi le rôle propriétaire : il possède toutes les tables (lecture
// complète pour pg_dump, création des objets pour pg_restore).
// PG_BIN_DIR (facultatif) : dossier de pg_dump / pg_restore s'ils ne sont pas
// dans le PATH (Windows : C:\Program Files\PostgreSQL\19\bin).
export function loadBackupConfig(env = process.env) {
  const problems = [];
  const migrationUrl = readPostgresUrl(env, 'DATABASE_MIGRATION_URL', problems);
  const value = env.BACKUP_ENCRYPTION_KEY;
  let backupKey;
  if (!value) {
    problems.push('BACKUP_ENCRYPTION_KEY est obligatoire (32 octets encodés en base64).');
  } else {
    backupKey = Buffer.from(value, 'base64');
    if (backupKey.length !== 32 || backupKey.toString('base64') !== value) {
      problems.push('BACKUP_ENCRYPTION_KEY doit être exactement 32 octets encodés en base64.');
    } else if (env.DATA_ENCRYPTION_KEY && value === env.DATA_ENCRYPTION_KEY) {
      problems.push('BACKUP_ENCRYPTION_KEY doit être différente de DATA_ENCRYPTION_KEY.');
    }
  }
  throwIfProblems(problems);
  return Object.freeze({ migrationUrl, backupKey, pgBinDir: env.PG_BIN_DIR || null });
}
