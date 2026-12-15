// Règles d'authentification (ADR-004, règle A07, cas d'abus AB9/AB10).
//
// Ce service ne connaît ni Express ni les cookies : il dit si des identifiants
// sont valides et à quel compte ils correspondent ; la route gère la session.

import { randomBytes } from 'node:crypto';
import {
  findAccountByEmail, findAccountById, recordFailedLogin, recordSuccessfulLogin,
} from '../repositories/accountRepository.js';
import { hashPassword, verifyPassword } from '../security/password.js';

// 5 échecs consécutifs verrouillent le compte 15 minutes : assez pour rendre
// la force brute inutile (quelques centaines d'essais par jour au plus), sans
// bloquer longtemps un utilisateur qui s'est trompé.
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

// Haché factice, calculé une fois. Pourquoi (AB10) : si l'e-mail est inconnu,
// on vérifie quand même un mot de passe contre ce haché, pour que la réponse
// prenne le même temps qu'avec un compte existant. Sans cela, la durée de
// réponse révélerait quels e-mails ont un compte.
let dummyHashPromise;
function dummyHash() {
  dummyHashPromise ??= hashPassword(randomBytes(32).toString('hex'));
  return dummyHashPromise;
}

// Données exposées de l'utilisateur : le minimum du contrat d'API.
// Pourquoi l'identifiant du COMPTE et non celui du client : il n'apparaît dans
// aucune autre route ; il ne permet pas de cibler une fiche client.
export function toPublicUser(account) {
  return { id: account.id_compte, role: account.role, firstName: account.prenom ?? null };
}

// Renvoie { ok: true, account } ou { ok: false, reason, accountId? }.
// `reason` sert uniquement au journal de sécurité : la réponse HTTP reste la
// même dans tous les cas d'échec, pour ne rien révéler (AB10).
export async function authenticate(email, password) {
  const account = await findAccountByEmail(email);
  if (!account) {
    await verifyPassword(await dummyHash(), password);
    return { ok: false, reason: 'unknown_account' };
  }

  // Le mot de passe est vérifié même si le compte est verrouillé ou inactif :
  // même temps de réponse dans tous les cas.
  const passwordValid = await verifyPassword(account.mot_de_passe_hash, password);

  // Pourquoi un compte verrouillé refuse même le BON mot de passe : sinon
  // l'attaquant pourrait continuer à tester pendant le verrouillage et saurait
  // qu'il a trouvé dès qu'une réponse diffère.
  if (account.verrouille) return { ok: false, reason: 'account_locked', accountId: account.id_compte };

  if (!passwordValid) {
    const state = await recordFailedLogin(account.id_compte, { maxFailures: MAX_FAILED_LOGINS, lockMinutes: LOCK_MINUTES });
    const justLocked = state.echecs_connexion >= MAX_FAILED_LOGINS;
    return { ok: false, reason: justLocked ? 'account_locked_now' : 'bad_password', accountId: account.id_compte };
  }

  if (!account.actif) return { ok: false, reason: 'inactive_account', accountId: account.id_compte };

  await recordSuccessfulLogin(account.id_compte);
  return { ok: true, account };
}

// Relit le compte d'une session à chaque requête protégée.
// Pourquoi relire la base au lieu de faire confiance à la session : un compte
// désactivé ou dont le rôle a changé perd ses droits immédiatement, sans
// attendre l'expiration de la session (A01/A08).
export async function loadActiveAccount(accountId) {
  const account = await findAccountById(accountId);
  return account && account.actif ? account : null;
}
