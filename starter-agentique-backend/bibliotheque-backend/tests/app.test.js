// Tests du socle HTTP sans base de données : santé, format d'erreur, en-têtes
// de sécurité, contrôle d'Origin et refus par défaut.
// Pourquoi en mémoire (supertest) : vérifie le comportement exact de l'API sans
// ouvrir de port.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const { app } = createTestApp();

describe('GET /api/health', () => {
  it('répond { status: "ok" } sans autre information', async () => {
    const response = await request(app).get('/api/health');
    assert.equal(response.status, 200);
    // Pourquoi deepEqual strict : toute donnée ajoutée (version, état de la
    // base…) serait une fuite d'information interdite par le contrat.
    assert.deepEqual(response.body, { status: 'ok' });
  });

  it("n'annonce pas le framework et envoie les en-têtes de sécurité (Helmet)", async () => {
    const response = await request(app).get('/api/health');
    assert.equal(response.headers['x-powered-by'], undefined);
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
    assert.ok(response.headers['content-security-policy']);
    assert.match(response.headers['x-request-id'], /^[0-9a-f-]{36}$/);
  });

  it("ne pose aucun cookie à un visiteur anonyme", async () => {
    const response = await request(app).get('/api/health');
    assert.equal(response.headers['set-cookie'], undefined);
  });
});

describe('CORS', () => {
  it("n'autorise que l'origine du frontend, avec les cookies", async () => {
    const allowed = await request(app).get('/api/health').set('Origin', TEST_ORIGIN);
    assert.equal(allowed.headers['access-control-allow-origin'], TEST_ORIGIN);
    assert.equal(allowed.headers['access-control-allow-credentials'], 'true');

    const other = await request(app).get('/api/health').set('Origin', 'https://site-malveillant.example');
    assert.equal(other.headers['access-control-allow-origin'], undefined);
  });
});

describe("Contrôle de l'en-tête Origin (CSRF, AB12)", () => {
  it('refuse une requête modifiante sans Origin', async () => {
    const response = await request(app).post('/api/auth/login').send({ email: 'a@example.test', password: 'x' });
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'FORBIDDEN');
  });

  it("refuse une requête modifiante venant d'un autre site", async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://site-malveillant.example')
      .send({ email: 'a@example.test', password: 'x' });
    assert.equal(response.status, 403);
  });
});

describe('Refus par défaut (A01)', () => {
  it('répond 401 à toute route /api non publique, même inexistante, sans session', async () => {
    for (const path of ['/api/auth/me', '/api/inexistante', '/api/clients']) {
      const response = await request(app).get(path);
      assert.equal(response.status, 401, path);
      assert.equal(response.body.error.code, 'UNAUTHENTICATED');
    }
  });

  it('répond 404 JSON hors de /api', async () => {
    const response = await request(app).get('/inexistante');
    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { error: { code: 'NOT_FOUND', message: 'Ressource introuvable.' } });
  });
});

describe("Format d'erreur", () => {
  it('refuse un JSON mal formé avec VALIDATION_ERROR', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set('Content-Type', 'application/json')
      .send('{"mal formé"');
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });

  it('refuse un corps de plus de 10 ko (AB14)', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ data: 'x'.repeat(11 * 1024) }));
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });

  it('refuse un corps de connexion contenant un champ inattendu (AB4)', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'a@example.test', password: 'x', role: 'bibliothecaire' });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.fields.role, 'Paramètre inconnu.');
  });
});
