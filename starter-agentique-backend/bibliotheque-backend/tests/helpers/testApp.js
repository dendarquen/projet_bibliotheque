// Construction de l'application pour les tests.
//
// Comment : configuration fictive (aucun secret réel), journal capturé en
// mémoire pour pouvoir vérifier ce qui y est écrit, magasin de sessions au
// choix (mémoire pour les tests sans base, PostgreSQL sinon).
// Pourquoi capturer le journal : la règle « aucun mot de passe, cookie ou
// e-mail dans les journaux » doit être prouvée par un test, pas supposée.

import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { loadAppConfig } from '../../src/config.js';
import { createLogger } from '../../src/security/logger.js';

export const TEST_ORIGIN = 'http://localhost:5173';

// `encryptionKey` : la même clé que celle du seed, pour que l'API puisse
// déchiffrer les numéros nationaux générés (tests clients, jalon 5).
// `extraEnv` : variables supplémentaires (ex. NODE_ENV, FRONTEND_DIST_DIR).
export function buildTestConfig(databaseUrl = 'postgres://inutilise:inutilise@127.0.0.1:1/inutilise', encryptionKey = randomBytes(32), extraEnv = {}) {
  return loadAppConfig({
    NODE_ENV: 'test',
    PORT: '3000',
    FRONTEND_ORIGIN: TEST_ORIGIN,
    DATABASE_URL: databaseUrl,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    DATA_ENCRYPTION_KEY: encryptionKey.toString('base64'),
    LOG_LEVEL: 'info',
    ...extraEnv,
  });
}

// Renvoie { app, logLines } ; logLines contient chaque ligne JSON écrite.
// Pourquoi relever la limite générale par défaut : une suite de tests envoie
// des centaines de requêtes en quelques secondes depuis la même « IP » ; un
// test dédié vérifie la vraie limite en la fixant explicitement.
export function createTestApp({ sessionStore = new session.MemoryStore(), options = {}, encryptionKey, env } = {}) {
  // librarianMfa: false par défaut ICI SEULEMENT : la plupart des fichiers de
  // test connectent le bibliothécaire sans téléphone ; la double
  // authentification elle-même est testée dans mfa.test.js (option à vrai),
  // et l'application réelle l'exige toujours (src/app.js).
  options = { apiRateLimit: { limit: 100_000 }, librarianMfa: false, ...options };
  const logLines = [];
  const destination = new Writable({
    write(chunk, encoding, callback) {
      logLines.push(chunk.toString());
      callback();
    },
  });
  const app = createApp({
    config: buildTestConfig(undefined, encryptionKey, env),
    logger: createLogger({ level: 'info', destination }),
    sessionStore,
    options,
  });
  return { app, logLines };
}
