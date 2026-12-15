// Reconnaissance des erreurs de contraintes PostgreSQL.
//
// Pourquoi : les services vérifient les règles avant d'écrire, mais deux
// requêtes simultanées peuvent passer la vérification en même temps ; la
// contrainte de la base reste alors le dernier rempart. Son erreur doit devenir
// un 409 propre, pas un 500 qui laisserait croire à une panne.
// Codes SQLSTATE : https://www.postgresql.org/docs/current/errcodes-appendix.html

export const PG_UNIQUE_VIOLATION = '23505';
export const PG_FOREIGN_KEY_VIOLATION = '23503';
// Suppression bloquée par une clé étrangère ON DELETE RESTRICT. Pourquoi un
// code distinct : depuis PostgreSQL 18, RESTRICT renvoie 23001 (et non plus
// 23503 comme NO ACTION) ; les deux doivent devenir un 409 (vérifié sur 19).
export const PG_RESTRICT_VIOLATION = '23001';

export function isPgError(error, code) {
  return error?.code === code;
}
