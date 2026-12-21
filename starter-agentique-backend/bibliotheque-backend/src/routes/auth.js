// Routes d'authentification du contrat d'API.
//
// - POST /api/auth/login et POST /api/auth/login/mfa : publiques (on ne peut
//   pas exiger une session pour en ouvrir une), limitées en débit.
// - POST /api/auth/logout, GET /api/auth/me, POST /api/auth/password et
//   POST /api/auth/mfa/setup|confirm : protégées par requireAuth, appliqué
//   globalement par app.js (refus par défaut). Ce sont les SEULES routes
//   permises tant que le mot de passe est provisoire ou que la double
//   authentification du bibliothécaire n'est pas activée (requirePasswordChanged
//   et requireMfaEnrolled sont montés juste après elles).
//
// Connexion du bibliothécaire avec double authentification (audit OWASP du
// 2026-12-21, 7.2), en deux temps :
//   1. mot de passe juste → la session est seulement « en attente » : elle ne
//      contient pas `user`, donc requireAuth refuse TOUTE route protégée ;
//   2. code du téléphone (ou code de secours) juste, dans les 5 minutes →
//      session régénérée et complète.

import { Router } from 'express';
import { AppError } from '../errors.js';
import { requireRole } from '../middlewares/requireAuth.js';
import { loginSchema, mfaConfirmSchema, mfaLoginSchema, passwordChangeSchema } from '../schemas/authSchemas.js';
import { parseEmptyBody, parseEmptyQuery } from '../schemas/recommendationSchemas.js';
import { parseOrThrow } from '../schemas/validation.js';
import {
  authenticate, changePassword, completeLogin, loadActiveAccount, recordSecondFactorFailure, toPublicUser,
} from '../services/authService.js';

// Message identique pour TOUT échec (e-mail inconnu, mauvais mot de passe,
// compte verrouillé ou désactivé). Pourquoi : un message différent dirait à un
// attaquant quels e-mails ont un compte (AB10).
const LOGIN_FAILED_MESSAGE = 'Identifiants incorrects.';
const LOCKED_MESSAGE = 'Trop d\'erreurs : votre compte est verrouillé pendant 15 minutes.';

// Délai pour saisir le second facteur après le mot de passe. Pourquoi court :
// une session « en attente » abandonnée sur un poste partagé ne doit pas
// rester utilisable par la personne suivante.
export const MFA_PENDING_TIMEOUT_MS = 5 * 60 * 1000;

// express-session utilise des fonctions à rappel ; ces enveloppes permettent
// d'écrire la route avec async/await.
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((error) => (error ? reject(error) : resolve())));
const save = (req) => new Promise((resolve, reject) => req.session.save((error) => (error ? reject(error) : resolve())));
const destroy = (req) => new Promise((resolve, reject) => req.session.destroy((error) => (error ? reject(error) : resolve())));

// Ouvre la session complète. Pourquoi régénérer : un identifiant de session
// connu de l'attaquant avant la connexion (fixation de session) devient
// inutilisable. Pourquoi si peu de données : la session est stockée en base ;
// ni e-mail ni nom, seulement l'identifiant opaque, l'heure de connexion
// (expiration absolue) et la version du mot de passe (une session ouverte
// avant un changement de mot de passe est ensuite refusée).
async function openSession(req, account) {
  await regenerate(req);
  req.session.user = {
    accountId: account.id_compte,
    authenticatedAt: Date.now(),
    passwordVersion: account.version_mot_de_passe,
  };
  await save(req);
}

// librarianMfa : double authentification exigée du bibliothécaire (toujours en
// production ; option de code réservée aux tests, jamais lue dans l'environnement).
export function publicAuthRouter({ loginLimiter, mfa, librarianMfa = true, mfaPendingTimeoutMs = MFA_PENDING_TIMEOUT_MS }) {
  const router = Router();

  router.post('/auth/login', loginLimiter, async (req, res) => {
    const { email, password } = parseOrThrow(loginSchema, req.body, 'Identifiants invalides.');
    const result = await authenticate(email, password, { librarianMfa });

    if (!result.ok) {
      // Journal de sécurité : raison réelle et identifiant OPAQUE du compte,
      // jamais l'e-mail saisi ni le mot de passe (A09).
      req.log?.warn({ event: 'login_failure', reason: result.reason, accountId: result.accountId, ip: req.ip });
      if (result.temporaryExpired) {
        throw new AppError(401, 'TEMPORARY_PASSWORD_EXPIRED',
          'Votre mot de passe provisoire a expiré. Adressez-vous au guichet de la bibliothèque pour en recevoir un nouveau.');
      }
      throw new AppError(401, 'UNAUTHENTICATED', LOGIN_FAILED_MESSAGE);
    }

    if (result.secondFactorRequired) {
      // Étape 1 sur 2 : session « en attente », sans aucun droit.
      await regenerate(req);
      req.session.pendingMfa = {
        accountId: result.account.id_compte,
        passwordVersion: result.account.version_mot_de_passe,
        startedAt: Date.now(),
      };
      await save(req);
      req.log?.info({ event: 'login_mfa_pending', accountId: result.account.id_compte });
      res.json({ mfaRequired: true });
      return;
    }

    await openSession(req, result.account);
    req.log?.info({ event: 'login_success', accountId: result.account.id_compte });
    res.json({ user: toPublicUser(result.account, { librarianMfa }) });
  });

  // Étape 2 sur 2 : code du téléphone ou code de secours.
  router.post('/auth/login/mfa', loginLimiter, async (req, res) => {
    const { code } = parseOrThrow(mfaLoginSchema, req.body, 'Code invalide.');
    const pending = req.session?.pendingMfa;
    if (!pending) throw new AppError(401, 'UNAUTHENTICATED', 'Veuillez vous connecter.');

    // Session en attente trop ancienne, compte désactivé ou mot de passe changé
    // entre-temps : on recommence depuis le début.
    const account = Date.now() - pending.startedAt <= mfaPendingTimeoutMs
      ? await loadActiveAccount(pending.accountId)
      : null;
    if (!account || account.version_mot_de_passe !== pending.passwordVersion) {
      await destroy(req);
      throw new AppError(401, 'UNAUTHENTICATED', 'Délai dépassé : reconnectez-vous.');
    }
    if (account.verrouille) {
      await destroy(req);
      throw new AppError(401, 'UNAUTHENTICATED', LOCKED_MESSAGE);
    }

    const result = await mfa.verifyLogin(account.id_compte, code);
    if (!result.ok) {
      const locked = await recordSecondFactorFailure(account.id_compte);
      // `locked` : ce mauvais code vient de verrouiller le compte (déclenche
      // l'alerte « compte verrouillé », src/security/alerts.js).
      req.log?.warn({ event: 'login_failure', reason: 'bad_second_factor', locked, method: result.method, accountId: account.id_compte, ip: req.ip });
      if (locked) {
        // Pourquoi fermer la session : plus aucun essai possible avant 15 min.
        await destroy(req);
        throw new AppError(401, 'UNAUTHENTICATED', LOCKED_MESSAGE);
      }
      throw new AppError(400, 'VALIDATION_ERROR', 'Code incorrect.', {
        code: 'Code incorrect ou déjà utilisé. Vérifiez aussi l\'heure de votre téléphone.',
      });
    }

    await completeLogin(account.id_compte);
    await openSession(req, account);
    req.log?.info({ event: 'login_success', accountId: account.id_compte, secondFactor: result.method });
    const body = { user: toPublicUser(account, { librarianMfa }) };
    if (result.method === 'recovery_code') {
      // Prévenir quand les codes s'épuisent (il faudra réactiver la MFA).
      body.recoveryCodesLeft = result.recoveryCodesLeft;
      req.log?.warn({ event: 'recovery_code_used', accountId: account.id_compte, left: result.recoveryCodesLeft });
    }
    res.json(body);
  });

  return router;
}

export function protectedAuthRouter({ cookieName, cookieOptions, mfa, librarianMfa = true }) {
  const router = Router();
  const librarian = requireRole('bibliothecaire');

  router.get('/auth/me', (req, res) => {
    res.json({ user: toPublicUser(req.account, { librarianMfa }) });
  });

  // Changement de mot de passe (audit OWASP, 7.4) : obligatoire tant que le
  // mot de passe est provisoire, possible à tout moment ensuite.
  router.post('/auth/password', async (req, res) => {
    parseEmptyQuery(req.query);
    const input = parseOrThrow(passwordChangeSchema, req.body, 'Mot de passe invalide.');
    const accountId = req.account.id_compte;
    const result = await changePassword(req.account, input);
    if (!result.ok) {
      req.log?.warn({ event: 'password_change_failure', reason: result.reason, accountId });
      if (result.reason === 'bad_password') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Mot de passe invalide.', {
          currentPassword: 'Mot de passe actuel incorrect.',
        });
      }
      // Trop d'erreurs : compte verrouillé 15 minutes ET session fermée.
      // Pourquoi fermer la session : quelqu'un qui devine au hasard depuis un
      // poste resté ouvert ne doit plus pouvoir rien faire.
      await destroy(req);
      throw new AppError(401, 'UNAUTHENTICATED', LOCKED_MESSAGE);
    }
    // Nouvelle session (identifiant neuf) qui retient la nouvelle version :
    // elle reste valide, toutes les AUTRES sessions de ce compte sont refusées.
    const { authenticatedAt } = req.session.user;
    await regenerate(req);
    req.session.user = { accountId, authenticatedAt, passwordVersion: result.version };
    await save(req);
    req.log?.info({ event: 'password_changed', accountId });
    res.json({ user: { ...toPublicUser(req.account, { librarianMfa }), mustChangePassword: false } });
  });

  // Activation de la double authentification (bibliothécaire), étape 1 : la
  // clé à enregistrer dans l'application du téléphone. Une MFA déjà active ne
  // peut pas être remplacée ici (409) : une session volée ne suffit pas à la
  // détourner ; en cas de téléphone perdu, voir `npm run mfa:reset`.
  router.post('/auth/mfa/setup', librarian, async (req, res) => {
    parseEmptyBody(req.body);
    parseEmptyQuery(req.query);
    const setup = await mfa.startSetup(req.account);
    if (!setup) throw new AppError(409, 'CONFLICT', 'La double authentification est déjà activée.');
    req.log?.info({ event: 'mfa_setup_started', accountId: req.account.id_compte });
    // La réponse contient la clé secrète : aucun cache ne doit la garder.
    res.set('Cache-Control', 'no-store');
    res.json(setup);
  });

  // Étape 2 : premier code du téléphone → MFA active + codes de secours,
  // montrés UNE seule fois.
  router.post('/auth/mfa/confirm', librarian, async (req, res) => {
    parseEmptyQuery(req.query);
    const { code } = parseOrThrow(mfaConfirmSchema, req.body, 'Code invalide.');
    const result = await mfa.confirmSetup(req.account, code);
    if (result.error === 'no_pending_setup') {
      throw new AppError(409, 'CONFLICT', 'Aucune activation en cours : recommencez depuis le début.');
    }
    if (result.error === 'bad_code') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Code incorrect.', {
        code: 'Code incorrect. Vérifiez la clé saisie et l\'heure de votre téléphone.',
      });
    }
    req.log?.info({ event: 'mfa_enabled', accountId: req.account.id_compte });
    res.set('Cache-Control', 'no-store');
    res.json({
      recoveryCodes: result.recoveryCodes,
      user: toPublicUser({ ...req.account, totp_actif: true }, { librarianMfa }),
    });
  });

  router.post('/auth/logout', async (req, res) => {
    const accountId = req.account.id_compte;
    // Suppression côté serveur : l'ancien cookie, même copié, ne vaut plus rien.
    await destroy(req);
    // Le navigateur oublie aussi le cookie (mêmes attributs qu'à sa création,
    // sinon il ne serait pas effacé). maxAge est retiré : clearCookie fixe
    // lui-même une date d'expiration passée.
    const { maxAge, ...clearOptions } = cookieOptions;
    res.clearCookie(cookieName, clearOptions);
    req.log?.info({ event: 'logout', accountId });
    res.status(204).end();
  });

  return router;
}
