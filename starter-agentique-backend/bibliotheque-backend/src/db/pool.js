// Pool de connexions PostgreSQL partagé par toute l'API.
//
// Pourquoi un pool : ouvrir une connexion par requête HTTP est lent et peut
// saturer le serveur PostgreSQL ; le pool réutilise un nombre borné de
// connexions.
// Pourquoi ce module est le seul à créer le pool : toutes les requêtes passent
// par le rôle applicatif à droits restreints (DATABASE_URL), jamais par le rôle
// propriétaire du schéma.

import pg from 'pg';

let pool;

// `logger` est facultatif (scripts, tests) ; l'API lui passe son journal JSON.
export function createPool(databaseUrl, logger) {
  pool = new pg.Pool({
    connectionString: databaseUrl,
    // Pourquoi borner : protège PostgreSQL si l'API reçoit un pic de requêtes.
    max: 10,
    idleTimeoutMillis: 30_000,
    // Pourquoi un délai de connexion : si la base ne répond pas, l'API doit
    // échouer vite et proprement plutôt que d'accumuler des requêtes en attente.
    connectionTimeoutMillis: 5_000,
    // Pourquoi un délai par requête SQL : une requête anormalement longue (bug,
    // verrou oublié, abus) ne doit pas bloquer une connexion indéfiniment (A06).
    statement_timeout: 10_000,
  });

  // Pourquoi écouter « error » : une connexion inactive peut être coupée par le
  // serveur ; sans ce gestionnaire, Node arrêterait tout le processus. Le pool
  // remplace la connexion ; on se contente de le signaler, sans détail sensible.
  pool.on('error', (error) => {
    if (logger) logger.error({ event: 'db_idle_connection_lost', message: error.message });
    else console.error(`Connexion PostgreSQL inactive perdue : ${error.message}`);
  });

  return pool;
}

export function getPool() {
  if (!pool) throw new Error("Le pool PostgreSQL n'est pas initialisé (createPool non appelé).");
  return pool;
}

// Vérifie au démarrage que la base répond avec les identifiants fournis.
// Pourquoi : échec sûr (A10) ; mieux vaut refuser de démarrer qu'accepter des
// requêtes qui échoueront toutes.
export async function checkDatabaseConnection() {
  await getPool().query('SELECT 1');
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}

// Exécute `work(client)` dans une transaction : tout est validé, ou rien.
// Pourquoi : créer un livre ET ses liens d'auteurs, ou vérifier puis supprimer,
// doit être atomique ; une erreur au milieu ne laisse jamais un état partiel.
// Le client est toujours rendu au pool, même en cas d'erreur.
export async function withTransaction(work) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
