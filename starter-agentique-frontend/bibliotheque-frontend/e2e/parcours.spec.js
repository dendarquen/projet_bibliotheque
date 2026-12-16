// Parcours de bout en bout (jalon 7) : build de production sous CSP, API réelle,
// données fictives du seed. Aucun appel à OpenAI (pas de clé : 503 attendu).

import { expect, test } from '@playwright/test';
import { expectNoCspViolation, login, PASSWORD, runAxe, watchCsp } from './helpers.js';

test.skip(!PASSWORD, 'SEED_ACCOUNT_PASSWORD absent : lancer avec node --env-file=../../.env (voir playwright.config.js)');

test.beforeEach(async ({ page }) => {
  await watchCsp(page);
});

test('le build est servi avec la CSP de production et les en-têtes de sécurité', async ({ page }) => {
  const response = await page.goto('/');
  const headers = response.headers();
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoCspViolation(page);
});

test('visiteur au clavier : lien d\'évitement, recherche dans le catalogue, accessibilité', async ({ page }) => {
  await page.goto('/catalogue');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Aller au contenu' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#contenu')).toBeFocused();

  await page.getByLabel('Titre ou auteur').fill('brume');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Les Jardins de brume' })).toBeVisible();
  await expect(page).toHaveTitle('Catalogue — Bibliothèque');
  await runAxe(page);
  await expectNoCspViolation(page);
});

test('bibliothécaire : connexion au clavier, cookie inaccessible au JavaScript, écrans de gestion accessibles', async ({ page }) => {
  await login(page, 'bibliothecaire@example.test');
  await expect(page.getByRole('heading', { level: 1, name: 'Gestion' })).toBeVisible();
  // Cookie HttpOnly : le code de la page ne peut pas le lire (AB11).
  expect(await page.evaluate(() => document.cookie)).toBe('');
  await runAxe(page);

  for (const [link, heading] of [['Emprunts et retours', /Emprunts/], ['Clients', /Clients/], ['Livres et exemplaires', /Livres/]]) {
    await page.goto('/gestion');
    await page.getByRole('link', { name: link }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page.locator('#contenu')).toBeFocused();
    await page.getByRole('table').first().waitFor();
    await runAxe(page);
  }
  // La fiche client affiche le numéro national masqué, jamais en clair.
  await page.goto('/gestion/clients');
  await page.getByRole('link', { name: /Fictive/ }).first().click();
  await expect(page.getByText(/••••••••-\d{3}/)).toBeVisible();
  await expectNoCspViolation(page);
});

test('client : mes emprunts, recommandations indisponibles sans perte de quota, déconnexion', async ({ page }) => {
  await login(page, 'bruno.imaginaire@example.test');
  await expect(page.getByRole('heading', { level: 1, name: 'Mon espace' })).toBeVisible();
  await runAxe(page);

  // Un client n'accède pas à la gestion (garde d'affichage ; l'API refuse aussi).
  await page.goto('/gestion');
  await expect(page.getByRole('heading', { level: 1, name: 'Gestion' })).toHaveCount(0);

  await page.goto('/mon-espace/recommandations');
  const quota = page.getByText(/Demandes restantes/);
  await expect(quota).toBeVisible();
  const before = await quota.textContent();
  const button = page.getByRole('button', { name: 'Demander des recommandations' });
  if (await button.isEnabled()) {
    await button.click();
    await expect(page.getByRole('alert')).toContainText('indisponible pour le moment');
    // Sans clé OpenAI, la demande n'est pas décomptée.
    await expect(quota).toHaveText(before);
  }
  await runAxe(page);

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('link', { name: 'Connexion' })).toBeVisible();
  await page.goto('/mon-espace');
  await expect(page).toHaveURL(/\/connexion/);
  await expectNoCspViolation(page);
});

test("une erreur d'affichage est signalée à l'API sans donnée personnelle", async ({ page }) => {
  const reports = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/client-errors')) reports.push(request.postDataJSON());
  });
  await page.goto('/catalogue');
  // Erreur JavaScript non rattrapée, déclenchée comme le ferait un bogue.
  await page.evaluate(() => setTimeout(() => { throw new Error('Échec pour alice.fictive@example.test'); }, 0));
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0].message).toBe('Error: Échec pour [e-mail]');
  expect(reports[0].page).toBe('/catalogue');
});

test('la CSP bloque un script injecté dans la page (AB11)', async ({ page }) => {
  await page.goto('/catalogue');
  // Simule une injection réussie dans le DOM : le navigateur doit refuser de
  // l'exécuter (script-src 'self', sans 'unsafe-inline').
  const executed = await page.evaluate(async () => {
    window.__injected = false;
    const script = document.createElement('script');
    script.textContent = 'window.__injected = true;';
    document.body.append(script);
    await new Promise((resolve) => setTimeout(resolve, 50));
    return window.__injected;
  });
  expect(executed).toBe(false);
  expect(await page.evaluate(() => window.__cspViolations.length)).toBeGreaterThan(0);
});
