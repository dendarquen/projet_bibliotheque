// Assemblage de l'application Express : middlewares, routes, gestion d'erreurs.
//
// Pourquoi séparer app.js de server.js : les tests importent l'application et
// l'interrogent en mémoire (supertest) sans ouvrir de port ni dépendre de
// l'ordre de démarrage.
//
// L'ORDRE des middlewares est une décision de sécurité :
//   1. journal et en-têtes de sécurité, pour toutes les réponses (même d'erreur) ;
//   2. CORS, limite de corps, contrôle d'Origin, AVANT toute route ;
//   3. routes publiques explicitement listées dans le contrat d'API
//      (santé, catalogue, connexion, remontée d'erreurs du frontend) ;
//   4. requireAuth pour TOUT le reste : une route ajoutée plus tard est protégée
//      par défaut, même si son auteur oublie de le faire (règle A01).

import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { aiRateLimiter, apiRateLimiter, clientErrorRateLimiter, loginRateLimiter } from './middlewares/rateLimiters.js';
import { clientErrorsRouter } from './routes/clientErrors.js';
import { frontendRouter } from './routes/frontend.js';
import { requestLogger } from './middlewares/requestLogger.js';
import { requireAuth, requireMfaEnrolled, requirePasswordChanged } from './middlewares/requireAuth.js';
import { createSessionMiddleware, sessionCookieName, sessionCookieOptions } from './middlewares/session.js';
import { verifyOrigin } from './middlewares/verifyOrigin.js';
import { protectedAuthRouter, publicAuthRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { catalogAdminRouter } from './routes/catalogAdmin.js';
import { clientsLoansRouter } from './routes/clientsLoans.js';
import { recommendationsRouter } from './routes/recommendations.js';
import { wishlistsRouter } from './routes/wishlists.js';
import { createRecommender } from './integrations/openaiClient.js';
import { createFieldCrypto } from './security/fieldCrypto.js';
import { createMfaService } from './services/mfaService.js';
import { healthRouter } from './routes/health.js';
import { requireHttps } from './middlewares/requireHttps.js';

// config : configuration validée (src/config.js) ; logger : journal pino ;
// sessionStore : magasin des sessions (PostgreSQL en vrai, mémoire en test) ;
// options : réglages réduits pour les tests (limites, durée absolue) ; les
// tests y passent aussi un recommandeur SIMULÉ (aucun appel réel à OpenAI).
// options.librarianMfa (défaut : vrai) : double authentification exigée du
// bibliothécaire (audit OWASP 7.2). Pourquoi une option de CODE et non une
// variable d'environnement : en production (src/server.js), elle n'est jamais
// passée, donc toujours active ; seuls des tests qui ne portent pas sur la MFA
// la désactivent, comme ils remplacent OpenAI par un simulateur.
export function createApp({ config, logger, sessionStore, options = {} }) {
  const app = express();
  const librarianMfa = options.librarianMfa ?? true;
  const mfa = createMfaService({ masterKey: config.dataEncryptionKey });

  // Pourquoi : l'en-tête X-Powered-By annonce « Express » et facilite le choix
  // d'une attaque ciblée ; il n'apporte rien au client.
  app.disable('x-powered-by');
  // Nombre de proxys de confiance (voir TRUST_PROXY dans src/config.js).
  app.set('trust proxy', config.trustProxy);

  app.use(requestLogger(logger));
  // Avant tout le reste : rien n'est servi en clair en production (4.1).
  app.use(requireHttps(config));
  // En-têtes de sécurité par défaut de Helmet (nosniff, HSTS, frameguard,
  // CSP restrictive…) : l'API ne sert que du JSON, rien ne doit s'y exécuter.
  // HSTS d'un an (ADR-003) : une fois venu en HTTPS, le navigateur refuse le
  // HTTP pour ce site. Ignoré par les navigateurs tant que le site est en HTTP.
  app.use(helmet({ strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: true } }));
  // Pourquoi CORS limité à une origine exacte avec credentials : seul le
  // frontend peut lire les réponses d'une requête accompagnée du cookie ;
  // jamais d'origine générique « * » (règle A02). Pourquoi une liste plutôt
  // qu'une chaîne : avec une liste, l'en-tête n'est renvoyé qu'à l'origine
  // autorisée ; une autre origine ne reçoit aucune indication.
  app.use(cors({ origin: [config.frontendOrigin], credentials: true }));
  // Limite générale par IP AVANT la lecture du corps : une inondation est
  // refusée au plus tôt, au moindre coût (jalon 7, AB14).
  app.use('/api', apiRateLimiter(options.apiRateLimit));

  // Pourquoi une limite de 10 ko : aucune requête du contrat n'en a besoin de
  // plus ; un corps énorme ne sert qu'à épuiser la mémoire (AB14, A06).
  app.use(express.json({ limit: '10kb' }));
  app.use('/api', verifyOrigin(config.frontendOrigin));
  app.use(
    '/api',
    createSessionMiddleware({ nodeEnv: config.nodeEnv, secret: config.sessionSecret, store: sessionStore }),
  );

  // Routes publiques : santé, consultation du catalogue, connexion.
  app.use('/api', healthRouter);
  app.use('/api', catalogRouter);
  app.use('/api', publicAuthRouter({
    loginLimiter: loginRateLimiter(options.loginRateLimit),
    mfa,
    librarianMfa,
    mfaPendingTimeoutMs: options.mfaPendingTimeoutMs,
  }));
  // Remontée d'erreurs du frontend : publique (une erreur peut survenir avant
  // la connexion), mais limitée et filtrée (AB16).
  app.use('/api', clientErrorsRouter({ limiter: clientErrorRateLimiter(options.clientErrorRateLimit) }));

  // Refus par défaut : tout ce qui suit exige une session valide.
  app.use('/api', requireAuth({ absoluteTimeoutMs: options.absoluteTimeoutMs }));
  app.use(
    '/api',
    protectedAuthRouter({
      cookieName: sessionCookieName(config.nodeEnv),
      cookieOptions: sessionCookieOptions(config.nodeEnv),
      mfa,
      librarianMfa,
    }),
  );
  // Mot de passe provisoire : seules les routes de session ci-dessus (me,
  // logout, changement de mot de passe) restent permises ; tout ce qui suit
  // répond 403 PASSWORD_CHANGE_REQUIRED (audit OWASP, 7.4).
  app.use('/api', requirePasswordChanged());
  // Bibliothécaire sans double authentification activée : seules les routes
  // de session et d'activation ci-dessus restent permises (audit OWASP, 7.2).
  app.use('/api', requireMfaEnrolled({ enforce: librarianMfa }));
  // Gestion du catalogue : chaque route exige en plus le rôle bibliothécaire.
  app.use('/api', catalogAdminRouter);
  // Clients et emprunts : rôle vérifié route par route (bibliothécaire ou client).
  app.use('/api', clientsLoansRouter({ fieldCrypto: createFieldCrypto(config.dataEncryptionKey) }));
  // Recommandations IA (rôle client) : OpenAI seulement si une clé est configurée.
  app.use('/api', recommendationsRouter({
    recommender: options.recommender ?? createRecommender(config.openai),
    aiRateLimiter: aiRateLimiter(options.aiRateLimit),
  }));
  // Listes de souhaits : rôle client pour les siennes, bibliothécaire pour toutes.
  app.use('/api', wishlistsRouter);

  // Interface (build du frontend), si FRONTEND_DIST_DIR est configuré (jalon 8).
  // Montée APRÈS /api : une adresse /api inconnue reste une erreur JSON
  // (401/404), jamais la page d'accueil.
  if (config.frontendDistDir) {
    app.use(frontendRouter({ distDir: config.frontendDistDir, production: config.nodeEnv === 'production' }));
  }

  // Toujours en dernier : ils reçoivent ce qu'aucune route n'a traité.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
