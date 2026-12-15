// Routes d'authentification du contrat d'API.
//
// - POST /api/auth/login  : publique (on ne peut pas exiger une session pour
//   en ouvrir une), limitée en débit.
// - POST /api/auth/logout et GET /api/auth/me : protégées par requireAuth,
//   appliqué globalement par app.js (refus par défaut).

import { Router } from 'express';
import { AppError } from '../errors.js';
import { loginSchema } from '../schemas/authSchemas.js';
import { parseOrThrow } from '../schemas/validation.js';
import { authenticate, toPublicUser } from '../services/authService.js';

// Message identique pour TOUT échec (e-mail inconnu, mauvais mot de passe,
// compte verrouillé ou désactivé). Pourquoi : un message différent dirait à un
// attaquant quels e-mails ont un compte (AB10).
const LOGIN_FAILED_MESSAGE = 'Identifiants incorrects.';

// express-session utilise des fonctions à rappel ; ces enveloppes permettent
// d'écrire la route avec async/await.
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((error) => (error ? reject(error) : resolve())));
const save = (req) => new Promise((resolve, reject) => req.session.save((error) => (error ? reject(error) : resolve())));
const destroy = (req) => new Promise((resolve, reject) => req.session.destroy((error) => (error ? reject(error) : resolve())));

export function publicAuthRouter({ loginLimiter }) {
  const router = Router();

  router.post('/auth/login', loginLimiter, async (req, res) => {
    const { email, password } = parseOrThrow(loginSchema, req.body, 'Identifiants invalides.');
    const result = await authenticate(email, password);

    if (!result.ok) {
      // Journal de sécurité : raison réelle et identifiant OPAQUE du compte,
      // jamais l'e-mail saisi ni le mot de passe (A09).
      req.log?.warn({ event: 'login_failure', reason: result.reason, accountId: result.accountId, ip: req.ip });
      throw new AppError(401, 'UNAUTHENTICATED', LOGIN_FAILED_MESSAGE);
    }

    // Pourquoi régénérer : un identifiant de session connu de l'attaquant
    // avant la connexion (fixation de session) devient inutilisable.
    await regenerate(req);
    // Pourquoi si peu de données en session : elle est stockée en base ; on n'y
    // met ni e-mail ni nom, seulement l'identifiant opaque et l'heure de
    // connexion (pour l'expiration absolue). Le rôle est relu à chaque requête.
    req.session.user = { accountId: result.account.id_compte, authenticatedAt: Date.now() };
    await save(req);

    req.log?.info({ event: 'login_success', accountId: result.account.id_compte });
    res.json({ user: toPublicUser(result.account) });
  });

  return router;
}

export function protectedAuthRouter({ cookieName, cookieOptions }) {
  const router = Router();

  router.get('/auth/me', (req, res) => {
    res.json({ user: toPublicUser(req.account) });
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
