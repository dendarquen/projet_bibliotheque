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

export default defineConfig(({ mode }) => {
  // Pourquoi ne charger que DEV_API_* ici : ce .env contient aussi les secrets
  // du backend ; la configuration Vite n'a besoin que de l'adresse du proxy et
  // n'a donc aucune raison de lire le reste.
  const devEnv = loadEnv(mode, ROOT_ENV_DIR, 'DEV_API_');

  return {
    plugins: [react()],
    envDir: ROOT_ENV_DIR,
    // Pourquoi l'expliciter : c'est la barrière qui empêche une variable secrète
    // (OPENAI_API_KEY, SESSION_SECRET…) d'être intégrée au JavaScript public.
    envPrefix: 'VITE_',
    server: {
      // Pourquoi un proxy : le navigateur appelle /api sur la même origine que
      // l'interface (localhost:5173) ; Vite relaie vers le backend. Le cookie de
      // session SameSite=Strict est ainsi envoyé, et aucun CORS n'est nécessaire
      // en développement (ADR-004 backend, ADR-002 frontend).
      proxy: {
        '/api': {
          target: devEnv.DEV_API_PROXY_TARGET || 'http://localhost:3000',
          // Pourquoi false : l'en-tête Origin reste celui du navigateur, que le
          // backend comparera à FRONTEND_ORIGIN pour bloquer le CSRF.
          changeOrigin: false,
        },
      },
      // En-têtes de sécurité compatibles avec le serveur de développement.
      // Pourquoi pas de CSP ici : le rechargement à chaud de Vite injecte du
      // script en ligne qu'une CSP stricte bloquerait. La CSP complète
      // (ADR-003) est appliquée par le serveur de production.
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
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
    },
  };
});
