// Crée (ou met à jour) la base et les deux rôles PostgreSQL de l'application.
//
// Pourquoi deux rôles (principe du moindre privilège, A01/A05) :
// - le rôle PROPRIÉTAIRE (DATABASE_MIGRATION_URL) possède le schéma ; seul lui
//   peut créer ou modifier des tables. Il n'est utilisé que par les migrations ;
// - le rôle APPLICATIF (DATABASE_URL) est celui de l'API : il lit et écrit des
//   lignes, mais ne peut ni créer, ni modifier, ni supprimer une table. Une
//   injection SQL réussie ne pourrait donc pas détruire ou altérer le schéma.
// Le superutilisateur (DATABASE_ADMIN_URL) ne sert qu'à cette mise en place,
// jamais à l'exécution de l'API (ADR-002).

import pg from 'pg';

// Extrait utilisateur, mot de passe et base d'une URL de connexion.
// Pourquoi decodeURIComponent : un mot de passe contenant « @ » ou « / » doit
// être encodé dans l'URL ; il faut créer le rôle avec sa valeur réelle.
function parseConnectionUrl(name, url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`${name} n'est pas une URL de connexion valide.`);
  }
  const user = decodeURIComponent(parsed.username);
  const password = decodeURIComponent(parsed.password);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!user || !password || !database) {
    throw new Error(`${name} doit contenir un utilisateur, un mot de passe et un nom de base.`);
  }
  return { user, password, database, host: parsed.host };
}

// Pourquoi ces contrôles : des URL incohérentes donneraient des rôles créés sur
// une base mais utilisés sur une autre, ou un seul rôle cumulant tous les droits,
// ce qui annulerait la séparation recherchée.
function assertConsistent(owner, app) {
  if (owner.user === app.user) {
    throw new Error('DATABASE_MIGRATION_URL et DATABASE_URL doivent utiliser deux rôles différents.');
  }
  if (owner.database !== app.database || owner.host !== app.host) {
    throw new Error('DATABASE_MIGRATION_URL et DATABASE_URL doivent viser la même base sur le même serveur.');
  }
}

// Crée le rôle s'il n'existe pas, sinon réaligne son mot de passe sur le .env.
// Pourquoi NOSUPERUSER/NOCREATEDB/NOCREATEROLE explicites : un rôle préexistant
// mal configuré ne doit pas garder des pouvoirs d'administration.
// Les noms et mots de passe ne peuvent pas être passés en paramètres ($1) dans
// CREATE ROLE ; ils sont donc échappés par le pilote (escapeIdentifier /
// escapeLiteral) pour empêcher toute injection SQL via le .env.
async function upsertLoginRole(admin, { user, password }) {
  const { rowCount } = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [user]);
  const verb = rowCount === 0 ? 'CREATE' : 'ALTER';
  await admin.query(
    `${verb} ROLE ${admin.escapeIdentifier(user)} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE ` +
      `PASSWORD ${admin.escapeLiteral(password)}`,
  );
}

async function ensureDatabase(admin, { database, owner }) {
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
  if (rowCount === 0) {
    await admin.query(
      `CREATE DATABASE ${admin.escapeIdentifier(database)} OWNER ${admin.escapeIdentifier(owner)} ENCODING 'UTF8'`,
    );
  }
}

// Droits à l'intérieur de la base.
async function grantPrivileges(db, { database, owner, app }) {
  const dbName = db.escapeIdentifier(database);
  const ownerRole = db.escapeIdentifier(owner);
  const appRole = db.escapeIdentifier(app);

  // Pourquoi : par défaut, tout rôle du serveur (PUBLIC) peut se connecter à la
  // base et utiliser le schéma public. On ferme tout, puis on ouvre au cas par cas.
  await db.query(`REVOKE ALL ON DATABASE ${dbName} FROM PUBLIC`);
  await db.query(`GRANT CONNECT ON DATABASE ${dbName} TO ${appRole}`);
  await db.query('REVOKE ALL ON SCHEMA public FROM PUBLIC');
  await db.query(`ALTER SCHEMA public OWNER TO ${ownerRole}`);
  await db.query(`GRANT USAGE ON SCHEMA public TO ${appRole}`);

  // Pourquoi des privilèges PAR DÉFAUT : chaque table créée plus tard par une
  // migration (rôle propriétaire) sera automatiquement accessible en lecture et
  // écriture de lignes à l'API, sans jamais lui donner de droit sur la structure.
  await db.query(
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${ownerRole} IN SCHEMA public ` +
      `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${appRole}`,
  );
  await db.query(
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${ownerRole} IN SCHEMA public ` +
      `GRANT USAGE, SELECT ON SEQUENCES TO ${appRole}`,
  );

  // Pourquoi aussi sur l'existant : si ce script est relancé après des
  // migrations (nouveau rôle applicatif, par exemple), les tables déjà créées
  // doivent recevoir les mêmes droits.
  await db.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${appRole}`);
  await db.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${appRole}`);
}

export async function setupDatabaseRoles({ adminUrl, ownerUrl, appUrl }) {
  const owner = parseConnectionUrl('DATABASE_MIGRATION_URL', ownerUrl);
  const app = parseConnectionUrl('DATABASE_URL', appUrl);
  assertConsistent(owner, app);

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await upsertLoginRole(admin, owner);
    await upsertLoginRole(admin, app);
    await ensureDatabase(admin, { database: owner.database, owner: owner.user });
  } finally {
    await admin.end();
  }

  // Pourquoi une seconde connexion : les droits sur un schéma se donnent depuis
  // la base concernée ; le superutilisateur s'y connecte avec ses identifiants.
  const targetUrl = new URL(adminUrl);
  targetUrl.pathname = `/${encodeURIComponent(owner.database)}`;
  const db = new pg.Client({ connectionString: targetUrl.toString() });
  await db.connect();
  try {
    await grantPrivileges(db, { database: owner.database, owner: owner.user, app: app.user });
  } finally {
    await db.end();
  }

  return { database: owner.database, ownerRole: owner.user, appRole: app.user };
}
