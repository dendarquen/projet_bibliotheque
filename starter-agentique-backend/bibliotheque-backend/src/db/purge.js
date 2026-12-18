// Purge des données personnelles arrivées à échéance (ADR-006, décision du
// 2026-12-16).
//
// Règles :
//   - suggestions de plus de 12 mois : supprimées (leurs liens Associer
//     partent avec elles, ON DELETE CASCADE) ;
//   - listes de souhaits de plus de 12 mois (décision du 2026-12-18) :
//     supprimées (leurs livres Souhaite partent avec elles, CASCADE) ;
//   - emprunts ENTIÈREMENT rendus depuis plus de 2 ans (dernier retour) :
//     supprimés avec leurs lignes Concerne. Un emprunt dont un exemplaire n'est
//     pas rendu est conservé, quelle que soit sa date.
// Pourquoi ces règles : l'historique de lecture révèle des centres d'intérêt
// (données sensibles) ; on ne le garde pas au-delà du nécessaire (minimisation).
// Les comptes inactifs (3 ans) ne sont pas traités : la notification préalable
// prévue par ADR-006 n'existe pas encore.
// Pourquoi l'horloge de la base : même référence que les dates enregistrées.
// Pourquoi une transaction : tout ou rien ; en mode « simulation », les
// suppressions sont annulées (ROLLBACK) après comptage.

import pg from 'pg';

const EXPIRED_SUGGESTIONS = `
  DELETE FROM suggestions WHERE date_heure < now() - interval '12 months'`;

const EXPIRED_WISHLISTS = `
  DELETE FROM liste_souhaits WHERE date_heure < now() - interval '12 months'`;

const EXPIRED_LOANS = `
  DELETE FROM emprunt e
   WHERE NOT EXISTS (SELECT 1 FROM concerne c WHERE c.id_emprunt = e.id_emprunt AND c.date_retour IS NULL)
     AND (SELECT max(c.date_retour) FROM concerne c WHERE c.id_emprunt = e.id_emprunt)
         < current_date - interval '2 years'`;

// `dryRun` : compte ce qui SERAIT supprimé, sans rien supprimer.
// Renvoie { suggestions, wishlists, loans } (nombres de lignes concernées).
export async function purgeExpiredData({ connectionString, dryRun = false }) {
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    await db.query('BEGIN');
    const suggestions = (await db.query(EXPIRED_SUGGESTIONS)).rowCount;
    const wishlists = (await db.query(EXPIRED_WISHLISTS)).rowCount;
    const loans = (await db.query(EXPIRED_LOANS)).rowCount;
    await db.query(dryRun ? 'ROLLBACK' : 'COMMIT');
    return { suggestions, wishlists, loans };
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await db.end();
  }
}
