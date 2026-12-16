// Tests de bout en bout (jalon 7) dans un vrai navigateur, avec Playwright.
//
// Comment : les tests visent le BUILD servi par `vite preview` (port 5173), qui
// applique la CSP de production d'ADR-003, et l'API réelle (base de
// développement remplie par `npm run db:seed -- --reset`).
// Pourquoi le navigateur Edge déjà installé (channel « msedge ») : aucun
// navigateur supplémentaire à télécharger.
// Lancement (API démarrée à part ; le .env racine fournit SEED_ACCOUNT_PASSWORD
// sans être affiché) :
//   npm run build
//   node --env-file=../../.env node_modules/@playwright/test/cli.js test

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // Un seul navigateur à la fois : les parcours partagent la base de développement.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    channel: 'msedge',
    headless: true,
    locale: 'fr-BE',
    timezoneId: 'Europe/Brussels',
    trace: 'off',
  },
  // Démarre la prévisualisation du build si elle ne tourne pas déjà.
  webServer: {
    command: 'npx vite preview',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
