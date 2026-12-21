// Redirection HTTP → HTTPS par l'API (audit OWASP du 2026-12-21, 4.1).
// Cas d'abus : en-tête Host falsifié ou chemin « //autre-site » pour
// détourner la redirection (redirection ouverte) ; boucle de redirection sans
// proxy déclaré ; sonde de santé locale bloquée.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createTestApp } from './helpers/testApp.js';

const ORIGIN = 'https://bibliotheque.example.test';
const production = (trustProxy) => createTestApp({ env: { NODE_ENV: 'production', FRONTEND_ORIGIN: ORIGIN, TRUST_PROXY: String(trustProxy) } });

describe('Redirection HTTP → HTTPS', () => {
  it('en production derrière un proxy : 308 vers la même adresse en HTTPS', async () => {
    const { app, logLines } = production(1);
    const response = await request(app).get('/api/books?q=nuit').set('X-Forwarded-Proto', 'http');
    assert.equal(response.status, 308);
    assert.equal(response.headers.location, `${ORIGIN}/api/books?q=nuit`);
    assert.ok(logLines.some((line) => line.includes('"http_redirected"')));
    // Méthode conservée : un POST est redirigé, pas exécuté en clair.
    const post = await request(app).post('/api/auth/login').set('X-Forwarded-Proto', 'http').send({ email: 'a@example.test', password: 'x' });
    assert.equal(post.status, 308);
  });

  it('ne se laisse pas détourner vers un autre site', async () => {
    const { app } = production(1);
    const viaHost = await request(app).get('/catalogue').set('Host', 'site-pirate.example').set('X-Forwarded-Proto', 'http');
    assert.equal(viaHost.headers.location, `${ORIGIN}/catalogue`);
    const viaPath = await request(app).get('//site-pirate.example/x').set('X-Forwarded-Proto', 'http');
    assert.ok(viaPath.headers.location.startsWith(`${ORIGIN}/`));
    assert.equal(new URL(viaPath.headers.location).host, 'bibliotheque.example.test');
  });

  it('laisse passer le HTTPS, la sonde de santé, le développement et TRUST_PROXY=0', async () => {
    const { app } = production(1);
    assert.notEqual((await request(app).get('/api/categories').set('X-Forwarded-Proto', 'https')).status, 308);
    assert.notEqual((await request(app).get('/api/health').set('X-Forwarded-Proto', 'http')).status, 308);
    const { app: noProxy } = production(0);
    assert.notEqual((await request(noProxy).get('/api/health')).status, 308);
    assert.notEqual((await request(noProxy).get('/api/categories')).status, 308);
    const { app: dev } = createTestApp();
    assert.notEqual((await request(dev).get('/api/categories').set('X-Forwarded-Proto', 'http')).status, 308);
  });
});
