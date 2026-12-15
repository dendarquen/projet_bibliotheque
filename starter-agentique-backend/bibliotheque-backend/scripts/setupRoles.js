// Commande `npm run db:roles` : crée la base et ses deux rôles (voir src/db/roles.js).
//
// À lancer une fois par environnement, AVANT `npm run db:migrate`, avec un
// compte administrateur PostgreSQL (DATABASE_ADMIN_URL). Pourquoi séparer cette
// étape : c'est la seule qui exige des droits d'administration ; une fois faite,
// DATABASE_ADMIN_URL peut être retirée du .env.
// Rejouable : les rôles existants sont réalignés (mot de passe, droits).

import { loadRolesConfig } from '../src/config.js';
import { setupDatabaseRoles } from '../src/db/roles.js';

try {
  const { database, ownerRole, appRole } = await setupDatabaseRoles(loadRolesConfig());
  // Pourquoi n'afficher que les noms : les mots de passe ne doivent jamais
  // apparaître dans un terminal ou un journal.
  console.log(`Base « ${database} » prête : propriétaire « ${ownerRole} », rôle applicatif « ${appRole} ».`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
