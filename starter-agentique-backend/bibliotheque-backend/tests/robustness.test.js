// Tests de robustesse du jalon 7, sans base de données.
//
// Couvre : remontée d'erreurs du frontend (F7, AB16 : schéma strict, données
// personnelles effacées du journal, débit limité), limite générale par IP
// (AB14), erreur inattendue sans détail technique (AB15).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { scrubText } from '../src/security/scrubText.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const report = (overrides = {}) => ({
  message: "TypeError: Cannot read properties of undefined (reading 'title')",
  page: '/mon-espace/recommandations',
  timestamp: '2026-12-16T10:00:00.000Z',
  ...overrides,
});
const send = (app, body) => request(app).post('/api/client-errors').set('Origin', TEST_ORIGIN).send(body);

describe('POST /api/client-errors (F7, AB16)', () => {
  it('accepte un rapport sans session et répond 204 sans contenu', async () => {
    const { app, logLines } = createTestApp();
    const response = await send(app, report());
    assert.equal(response.status, 204);
    assert.equal(response.text, '');
    assert.ok(logLines.some((line) => line.includes('"client_error"') && line.includes('reading')));
  });

  it("efface e-mails, numéros et identifiants avant d'écrire dans le journal", async () => {
    const { app, logLines } = createTestApp();
    const leaked = 'Échec pour alice.fictive@example.test (99.13.01-001.05) client 22222222-2222-4222-8222-222222222222';
    assert.equal((await send(app, report({ message: leaked }))).status, 204);
    const journal = logLines.join('\n');
    for (const secret of ['alice.fictive', 'example.test', '001.05', '22222222-2222']) {
      assert.ok(!journal.includes(secret), `trouvé dans le journal : ${secret}`);
    }
    assert.ok(journal.includes('[e-mail]') && journal.includes('[nombre]') && journal.includes('[id]'));
  });

  it('refuse champs inconnus, message trop long, chemin avec paramètres ou date invalide', async () => {
    const { app } = createTestApp();
    const invalid = [
      { ...report(), formData: { email: 'x@example.test' } },
      report({ message: 'x'.repeat(501) }),
      report({ message: '   ' }),
      report({ page: '/catalogue?q=secret' }),
      report({ page: '/catalogue#section' }),
      report({ page: 'https://autre.example.test/' }),
      report({ timestamp: 'hier' }),
      {},
    ];
    for (const body of invalid) {
      const response = await send(app, body);
      assert.equal(response.status, 400, JSON.stringify(body).slice(0, 80));
      assert.equal(response.body.error.code, 'VALIDATION_ERROR');
    }
  });

  it("exige l'en-tête Origin du frontend (CSRF, comme toute écriture)", async () => {
    const { app } = createTestApp();
    const response = await request(app).post('/api/client-errors').send(report());
    assert.equal(response.status, 403);
  });

  it('limite le débit par adresse IP (429)', async () => {
    const { app } = createTestApp({ options: { clientErrorRateLimit: { limit: 2 } } });
    assert.equal((await send(app, report())).status, 204);
    assert.equal((await send(app, report())).status, 204);
    const limited = await send(app, report());
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, 'RATE_LIMITED');
  });

  it('nettoie aussi les caractères de contrôle (pas de fausse ligne de journal)', () => {
    assert.equal(scrubText('a\nb\r\tc'), 'a b  c');
  });
});

describe('Limite générale par IP (AB14)', () => {
  it('répond 429 RATE_LIMITED au-delà de la limite, sur toute route /api', async () => {
    const { app, logLines } = createTestApp({ options: { apiRateLimit: { limit: 3 } } });
    for (let index = 0; index < 3; index += 1) assert.equal((await request(app).get('/api/health')).status, 200);
    const limited = await request(app).get('/api/health');
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, 'RATE_LIMITED');
    assert.ok(limited.headers.ratelimit, 'en-tête RateLimit pour savoir quand réessayer');
    assert.ok(logLines.some((line) => line.includes('"api_rate_limited"')));
  });

  it('ne s\'applique pas hors de /api', async () => {
    const { app } = createTestApp({ options: { apiRateLimit: { limit: 1 } } });
    await request(app).get('/api/health');
    assert.equal((await request(app).get('/autre')).status, 404);
  });
});

describe('Erreur inattendue (AB15)', () => {
  it('répond 500 avec un message neutre, sans trace ni détail technique', async () => {
    // Base injoignable dans l'application de test : la lecture du catalogue échoue.
    const { app, logLines } = createTestApp();
    const response = await request(app).get('/api/books');
    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { error: { code: 'INTERNAL_ERROR', message: 'Une erreur inattendue est survenue.' } });
    assert.ok(!/stack|at \w+ \(|pool|postgres|SELECT/i.test(response.text));
    // Le détail reste dans le journal du serveur, pour le diagnostic.
    assert.ok(logLines.some((line) => line.includes('"unexpected_error"')));
  });
});
