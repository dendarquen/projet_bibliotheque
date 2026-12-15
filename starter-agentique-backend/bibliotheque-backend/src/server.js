// Démarrage du serveur HTTP (et uniquement cela).
//
// Ordre volontaire : configuration validée → base joignable → écoute du port.
// Pourquoi : si une étape échoue, le processus s'arrête avec un message clair
// avant d'accepter la moindre requête (échec sûr, A10).

import { createApp } from './app.js';
import { ConfigError, loadAppConfig } from './config.js';
import { checkDatabaseConnection, closePool, createPool } from './db/pool.js';
import { createPgSessionStore } from './middlewares/session.js';
import { createLogger, describeError } from './security/logger.js';

async function start() {
  const config = loadAppConfig();
  const logger = createLogger({ level: config.logLevel });
  const pool = createPool(config.databaseUrl, logger);
  await checkDatabaseConnection();

  const app = createApp({ config, logger, sessionStore: createPgSessionStore(pool) });
  const server = app.listen(config.port, () => {
    logger.info({ event: 'server_started', port: config.port, nodeEnv: config.nodeEnv });
  });

  // Pourquoi un arrêt propre : laisser finir les requêtes en cours et rendre les
  // connexions à PostgreSQL, au lieu de couper des transactions en plein milieu
  // lors d'un redéploiement.
  const shutdown = () => {
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Pourquoi journaliser puis arrêter : une promesse rejetée sans gestionnaire
  // laisse l'application dans un état inconnu ; mieux vaut redémarrer (via le
  // superviseur) qu'accepter des requêtes dans cet état (A10).
  process.on('unhandledRejection', (error) => {
    logger.fatal({ event: 'unhandled_rejection', error: describeError(error) });
    process.exit(1);
  });
}

start().catch(async (error) => {
  // Pourquoi distinguer : une erreur de configuration est déjà formulée pour
  // l'humain ; les autres (base injoignable…) sont résumées à leur message.
  // Sortie texte simple : le journal n'existe peut-être pas encore.
  console.error(error instanceof ConfigError ? error.message : `Démarrage impossible : ${error.message}`);
  await closePool();
  process.exit(1);
});
