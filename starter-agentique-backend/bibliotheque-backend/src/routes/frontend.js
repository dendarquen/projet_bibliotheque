// Service de l'interface (build du frontend) par l'API, en production (jalon 8).
//
// Décision du 2026-12-16 : un seul serveur Node, une seule origine. Pourquoi :
// le cookie de session SameSite=Strict et le contrôle Origin (CSRF) exigent
// que l'interface et /api soient sur le même site ; servir les deux depuis le
// même processus le garantit sans proxy ni logiciel supplémentaire.
//
// Comment :
//   - fichiers du build servis tels quels (express.static, inclus dans Express) ;
//   - toute autre adresse GET hors /api renvoie index.html : c'est React Router
//     qui affiche la bonne page (ou « page introuvable ») ;
//   - en-têtes d'ADR-003 (CSP stricte, sans 'unsafe-inline') sur ces réponses.

import { join } from 'node:path';
import express, { Router } from 'express';

// CSP d'ADR-003 (frontend). upgrade-insecure-requests seulement en production :
// en local (HTTP), il forcerait le navigateur à demander les fichiers en HTTPS.
export function frontendCsp({ production }) {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(production ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

// Un an : les fichiers de /assets portent un condensat dans leur nom (ex.
// index-Bs4v5RAu.js) ; un nouveau build change le nom, le cache ne sert donc
// jamais une ancienne version.
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export function frontendRouter({ distDir, production }) {
  const router = Router();
  const csp = frontendCsp({ production });

  router.use((req, res, next) => {
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  router.use(
    express.static(distDir, {
      // index.html est servi plus bas, avec ses propres règles de cache.
      index: false,
      // Pourquoi refuser les fichiers « . » (.env, .git…) : même si l'un d'eux
      // se retrouvait par erreur dans le dossier du build, il ne serait pas servi.
      dotfiles: 'deny',
      setHeaders(res, filePath) {
        if (filePath.includes(`${join('assets', '')}`)) {
          res.setHeader('Cache-Control', `public, max-age=${ONE_YEAR_SECONDS}, immutable`);
        }
      },
    }),
  );

  // Repli de l'application monopage. Pourquoi GET/HEAD seulement : une autre
  // méthode hors /api n'a pas de sens et reçoit le 404 JSON habituel.
  // Pourquoi « no-cache » : après une mise à jour, le navigateur doit relire
  // index.html pour découvrir les nouveaux fichiers.
  router.get(/^(?!\/api(?:\/|$)).*/, (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(distDir, 'index.html'));
  });

  return router;
}
