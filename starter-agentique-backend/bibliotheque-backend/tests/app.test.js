// Tests du socle HTTP : route de santé et format d'erreur unique du contrat.
// Pourquoi en mémoire (supertest) : vérifie le comportement exact de l'API sans
// ouvrir de port ni nécessiter de base de données.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('GET /api/health', () => {
  it('répond { status: "ok" } sans autre information', async () => {
    const response = await request(app).get('/api/health');
    assert.equal(response.status, 200);
    // Pourquoi deepEqual strict : toute donnée ajoutée (version, état de la
    // base…) serait une fuite d'information interdite par le contrat.
    assert.deepEqual(response.body, { status: 'ok' });
  });

  it("n'annonce pas le framework utilisé", async () => {
    const response = await request(app).get('/api/health');
    assert.equal(response.headers['x-powered-by'], undefined);
  });
});

describe("Format d'erreur", () => {
  it('renvoie un 404 JSON pour une route inconnue', async () => {
    const response = await request(app).get('/api/inexistante');
    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { error: { code: 'NOT_FOUND', message: 'Ressource introuvable.' } });
  });

  it('refuse un JSON mal formé avec VALIDATION_ERROR', async () => {
    const response = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"mal formé"');
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });

  it('refuse un corps de plus de 10 ko (AB14)', async () => {
    const response = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ data: 'x'.repeat(11 * 1024) }));
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });
});
