// Outils communs aux tests de bout en bout.
//
// - watchCsp : enregistre toute violation de la CSP dans la page. Pourquoi via
//   addInitScript : il s'exécute avant le code de l'application, par le
//   navigateur lui-même (il n'est pas soumis à la CSP de la page).
// - runAxe : analyse d'accessibilité dans le vrai navigateur, contraste des
//   couleurs compris (impossible dans jsdom).
// - login : connexion par le formulaire, au clavier.

import { createRequire } from 'node:module';
import { expect } from '@playwright/test';

const require = createRequire(import.meta.url);
const AXE_SOURCE = require('axe-core').source;

export const PASSWORD = process.env.SEED_ACCOUNT_PASSWORD;

export async function watchCsp(page) {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__cspViolations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
}

export async function expectNoCspViolation(page) {
  expect(await page.evaluate(() => window.__cspViolations ?? [])).toEqual([]);
}

export async function runAxe(page) {
  // Injecté par le protocole de débogage du navigateur, pas par une balise
  // <script> : la CSP de la page n'est donc ni contournée ni modifiée.
  await page.evaluate(AXE_SOURCE);
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return result.violations.map((violation) => `${violation.id} : ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
  });
  expect(violations).toEqual([]);
}

export async function login(page, email) {
  await page.goto('/connexion');
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill(PASSWORD);
  await page.getByLabel('Mot de passe').press('Enter');
}
