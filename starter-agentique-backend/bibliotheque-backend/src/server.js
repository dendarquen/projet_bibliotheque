// Démarrage du serveur HTTP (et uniquement cela).
//
// Ordre volontaire : configuration validée → base joignable → écoute du port.
// Pourquoi : si une étape échoue, le processus s'arrête avec un message clair
// avant d'accepter la moindre requête (échec sûr, A10).

import { createApp } from './app.js';
import { ConfigError, loadAppConfig } from './config.js';
import { checkDatabaseConnection, closePool, createPool } from './db/pool.js';

async function start() {
  const config = loadAppConfig();
  createPool(config.databaseUrl);
  await checkDatabaseConnection();

  const server = createApp().listen(config.port, () => {
    console.log(`API démarrée sur le port ${config.port} (${config.nodeEnv}).`);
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
}

start().catch(async (error) => {
  // Pourquoi distinguer : une erreur de configuration est déjà formulée pour
  // l'humain ; les autres (base injoignable…) sont résumées à leur message.
  console.error(error instanceof ConfigError ? error.message : `Démarrage impossible : ${error.message}`);
  await closePool();
  process.exit(1);
});
