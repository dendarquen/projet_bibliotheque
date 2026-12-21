// Désactivation de la double authentification d'un compte bibliothécaire
// (téléphone perdu ET codes de secours épuisés ou perdus ; audit OWASP 7.2).
//
// Comment : clé TOTP et codes de secours effacés, version du mot de passe
// incrémentée (toutes les sessions ouvertes du compte sont fermées). À la
// connexion suivante, le bibliothécaire doit réactiver la MFA avec son
// nouveau téléphone avant toute autre action (requireMfaEnrolled).
// Pourquoi une commande d'administration du serveur et pas une route de
// l'API : celui qui a seulement volé le mot de passe (ou une session) ne doit
// pas pouvoir retirer le second facteur. Il faut un accès au serveur.

import pg from 'pg';

// Renvoie vrai si un compte bibliothécaire a été trouvé et réinitialisé.
export async function resetLibrarianMfa({ connectionString, email }) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    const { rows: [account] } = await client.query(
      `UPDATE compte
          SET totp_secret_chiffre = NULL, totp_actif = false, totp_dernier_pas = NULL,
              version_mot_de_passe = version_mot_de_passe + 1
        WHERE email = lower($1) AND role = 'bibliothecaire'
        RETURNING id_compte`,
      [email],
    );
    if (account) await client.query('DELETE FROM code_secours WHERE id_compte = $1', [account.id_compte]);
    await client.query('COMMIT');
    return Boolean(account);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}
