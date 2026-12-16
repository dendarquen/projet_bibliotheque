// Configuration Vite : serveur de développement, proxy /api et build.
//
// Fichier exécuté par Node sur le poste du développeur, jamais envoyé au
// navigateur. Seules les variables préfixées VITE_ finissent dans le bundle.

import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// Pourquoi la racine du dépôt : le projet a UN seul .env, partagé avec le
// backend (PLANNING_IMPLEMENTATION.md, « Configuration et secrets communs »).
const ROOT_ENV_DIR = fileURLToPath(new URL('../..', import.meta.url));

// En-têtes de sécurité communs (ADR-003).
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

// CSP de production d'ADR-003, appliquée à `vite preview` (qui sert le BUILD).
// Pourquoi : prouver, avant tout déploiement, que l'application construite
// fonctionne sans script ni style en ligne (pas de 'unsafe-inline').
// Différences assumées avec la production : pas de upgrade-insecure-requests
// ni de HSTS, car la prévisualisation locale est en HTTP ; le serveur de
// production (HTTPS) doit les ajouter.
export const PRODUCTION_CSP = [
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
].join('; ');

export default defineConfig(({ command, mode }) => {
  // Pourquoi : le .env racine est partagé avec le backend et contient
  // NODE_ENV=development. Vite reprend ce NODE_ENV d'un fichier .env et
  // produisait alors un BUILD DE DÉVELOPPEMENT (React non minifié, messages de
  // débogage, fichier 3 fois plus lourd) — constaté au jalon 7. Une chaîne vide
  // dit à Vite « pas de NODE_ENV utilisateur » (il ne la remplace pas) : le
  // build reste en production, sans toucher au .env du backend.
  if (command === 'build' && process.env.VITE_USER_NODE_ENV === undefined) {
    process.env.VITE_USER_NODE_ENV = '';
  }
  // Pourquoi ne charger que DEV_API_* ici : ce .env contient aussi les secrets
  // du backend ; la configuration Vite n'a besoin que de l'adresse du proxy et
  // n'a donc aucune raison de lire le reste.
  const devEnv = loadEnv(mode, ROOT_ENV_DIR, 'DEV_API_');
  // Pourquoi un proxy : le navigateur appelle /api sur la même origine que
  // l'interface (localhost:5173) ; Vite relaie vers le backend. Le cookie de
  // session SameSite=Strict est ainsi envoyé, et aucun CORS n'est nécessaire
  // (ADR-004 backend, ADR-002 frontend). Même proxy pour la prévisualisation.
  const apiProxy = {
    '/api': {
      target: devEnv.DEV_API_PROXY_TARGET || 'http://localhost:3000',
      // Pourquoi false : l'en-tête Origin reste celui du navigateur, que le
      // backend comparera à FRONTEND_ORIGIN pour bloquer le CSRF.
      changeOrigin: false,
    },
  };

  return {
    plugins: [react()],
    envDir: ROOT_ENV_DIR,
    // Pourquoi l'expliciter : c'est la barrière qui empêche une variable secrète
    // (OPENAI_API_KEY, SESSION_SECRET…) d'être intégrée au JavaScript public.
    envPrefix: 'VITE_',
    server: {
      proxy: apiProxy,
      // Pourquoi pas de CSP ici : le rechargement à chaud de Vite injecte du
      // script en ligne qu'une CSP stricte bloquerait. La CSP complète
      // (ADR-003) est vérifiée sur le build, avec `vite preview`.
      headers: SECURITY_HEADERS,
    },
    preview: {
      // Même port que le développement : c'est l'origine autorisée par l'API
      // (FRONTEND_ORIGIN) ; ne pas lancer les deux serveurs en même temps.
      port: 5173,
      strictPort: true,
      proxy: apiProxy,
      headers: { ...SECURITY_HEADERS, 'Content-Security-Policy': PRODUCTION_CSP },
    },
    build: {
      // Pourquoi pas de cartes de source en production : elles publieraient le
      // code source complet et ses commentaires.
      sourcemap: false,
    },
    test: {
      // Les tests du client HTTP n'ont pas besoin d'un DOM simulé.
      environment: 'node',
      include: ['tests/**/*.test.{js,jsx}'],
      // Les tests de bout en bout (e2e/) tournent dans un vrai navigateur, avec Playwright.
    },
  };
});
