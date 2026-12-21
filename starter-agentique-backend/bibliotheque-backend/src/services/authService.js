// Règles d'authentification (ADR-004, règle A07, cas d'abus AB9/AB10).
//
// Ce service ne connaît ni Express ni les cookies : il dit si des identifiants
// sont valides et à quel compte ils correspondent ; la route gère la session.

import { randomBytes } from 'node:crypto';
import {
  findAccountByEmail, findAccountById, recordFailedLogin, recordSuccessfulLogin, updatePassword,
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
// mustChangePassword : vrai tant que le mot de passe est provisoire ;
// mfaSetupRequired : vrai pour un bibliothécaire qui n'a pas encore activé la
// double authentification (quand elle est exigée). L'interface affiche alors
// d'office l'écran correspondant ; l'API, elle, refuse toute autre action
// (requirePasswordChanged, requireMfaEnrolled).
export function toPublicUser(account, { librarianMfa = true } = {}) {
  return {
    id: account.id_compte,
    role: account.role,
    firstName: account.prenom ?? null,
    mustChangePassword: Boolean(account.provisoire),
    mfaSetupRequired: librarianMfa && account.role === 'bibliothecaire' && !account.totp_actif,
  };
}

// Vrai si ce compte doit fournir un second facteur à la connexion.
export const needsSecondFactor = (account, { librarianMfa = true } = {}) =>
  librarianMfa && account.role === 'bibliothecaire' && Boolean(account.totp_actif);

// Renvoie { ok: true, account } ou { ok: false, reason, accountId? }.
// `reason` sert uniquement au journal de sécurité : la réponse HTTP reste la
// même dans tous les cas d'échec, pour ne rien révéler (AB10).
// `options.librarianMfa` : la double authentification du bibliothécaire est
// exigée (toujours en production ; certains tests la désactivent).
export async function authenticate(email, password, options = {}) {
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

  // Mot de passe provisoire non utilisé à temps (7 jours) : refusé, même juste.
  // Pourquoi un motif distinct dans la réponse (TEMPORARY_PASSWORD_EXPIRED) :
  // il n'est donné qu'à qui connaît le BON mot de passe, donc il ne révèle
  // rien à un attaquant (pas d'énumération) ; il dit au client quoi faire.
  if (account.provisoire_expire) {
    return { ok: false, reason: 'temporary_password_expired', accountId: account.id_compte, temporaryExpired: true };
  }

  // Second facteur attendu : le compteur d'échecs n'est PAS remis à zéro ici.
  // Pourquoi : sinon, avec le mot de passe, un attaquant pourrait se
  // reconnecter entre deux essais de code et deviner le code sans limite.
  if (needsSecondFactor(account, options)) return { ok: true, account, secondFactorRequired: true };

  await recordSuccessfulLogin(account.id_compte);
  return { ok: true, account };
}

// Second facteur réussi : connexion complète (compteur remis à zéro).
export const completeLogin = (accountId) => recordSuccessfulLogin(accountId);

// Second facteur faux : compté comme un échec de connexion (même seuil de 5,
// même verrouillage de 15 minutes). Renvoie vrai si le compte vient d'être verrouillé.
export async function recordSecondFactorFailure(accountId) {
  const state = await recordFailedLogin(accountId, { maxFailures: MAX_FAILED_LOGINS, lockMinutes: LOCK_MINUTES });
  return state.echecs_connexion >= MAX_FAILED_LOGINS;
}

// Relit le compte d'une session à chaque requête protégée.
// Pourquoi relire la base au lieu de faire confiance à la session : un compte
// désactivé ou dont le rôle a changé perd ses droits immédiatement, sans
// attendre l'expiration de la session (A01/A08).
export async function loadActiveAccount(accountId) {
  const account = await findAccountById(accountId);
  return account && account.actif ? account : null;
}

// Changement de mot de passe par l'utilisateur connecté (audit OWASP, 7.4).
// `account` : le compte relu par requireAuth (avec son haché actuel).
// Renvoie { ok: true, version } ou { ok: false, reason }.
// Pourquoi exiger l'ancien mot de passe alors que la session est valide : un
// poste resté ouvert ne doit pas permettre à un tiers de s'approprier le compte.
// Pourquoi compter les erreurs comme des échecs de connexion : sinon une
// session volée permettrait de deviner le mot de passe sans limite ; après 5
// erreurs, le compte est verrouillé et la session fermée (route).
export async function changePassword(account, { currentPassword, newPassword }) {
  const currentValid = await verifyPassword(account.mot_de_passe_hash, currentPassword);
  if (account.verrouille) return { ok: false, reason: 'account_locked' };
  if (!currentValid) {
    const state = await recordFailedLogin(account.id_compte, { maxFailures: MAX_FAILED_LOGINS, lockMinutes: LOCK_MINUTES });
    return { ok: false, reason: state.echecs_connexion >= MAX_FAILED_LOGINS ? 'account_locked_now' : 'bad_password' };
  }
  const version = await updatePassword(account.id_compte, await hashPassword(newPassword));
  return { ok: true, version };
}
