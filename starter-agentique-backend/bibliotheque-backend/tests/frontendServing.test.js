// Tests du service de l'interface par l'API (jalon 8), sans base de données.
//
// Un faux build (index.html, un fichier /assets, un fichier « .env » piège)
// est créé dans un dossier temporaire. On vérifie : repli de l'application
// monopage, CSP d'ADR-003, cache, fichiers cachés jamais servis, et que /api
// reste une API JSON (jamais la page d'accueil).

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { ConfigError, loadAppConfig } from '../src/config.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

describe("Service de l'interface par l'API (FRONTEND_DIST_DIR)", () => {
  let dist;
  let app;

  before(() => {
    dist = mkdtempSync(join(tmpdir(), 'bibliotheque-dist-'));
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Bibliothèque</title><div id="root"></div>');
    mkdirSync(join(dist, 'assets'));
    writeFileSync(join(dist, 'assets', 'index-abc123.js'), 'console.log("app");');
    writeFileSync(join(dist, '.env'), 'SECRET=ne-doit-jamais-sortir');
    ({ app } = createTestApp({ env: { FRONTEND_DIST_DIR: dist } }));
  });

  after(() => rmSync(dist, { recursive: true, force: true }));

  it("sert index.html avec la CSP d'ADR-003, sans cache", async () => {
    const response = await request(app).get('/');
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /text\/html/);
    assert.match(response.text, /<div id="root">/);
    const csp = response.headers['content-security-policy'];
    for (const directive of ["default-src 'self'", "script-src 'self'", "style-src 'self'", "frame-ancestors 'none'", "object-src 'none'"]) {
      assert.ok(csp.includes(directive), directive);
    }
    assert.ok(!csp.includes('unsafe-inline'));
    assert.ok(!csp.includes('upgrade-insecure-requests'), 'pas en HTTP local');
    assert.equal(response.headers['cache-control'], 'no-cache');
    assert.equal(response.headers['referrer-policy'], 'strict-origin-when-cross-origin');
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
    assert.match(response.headers['strict-transport-security'], /max-age=31536000/);
  });

  it("renvoie index.html pour toute page de l'application (React Router choisit l'écran)", async () => {
    for (const path of ['/catalogue', '/catalogue/9791099999016', '/gestion/clients', '/page-inexistante']) {
      const response = await request(app).get(path);
      assert.equal(response.status, 200, path);
      assert.match(response.text, /<div id="root">/, path);
    }
  });

  it('met en cache longue durée les fichiers à empreinte de /assets', async () => {
    const response = await request(app).get('/assets/index-abc123.js');
    assert.equal(response.status, 200);
    assert.match(response.headers['cache-control'], /max-age=31536000, immutable/);
  });

  it('ne sert jamais un fichier caché (.env) présent par erreur dans le build', async () => {
    // express.static refuse le fichier, puis laisse la main au repli : le
    // visiteur reçoit la page d'accueil, jamais le contenu du fichier.
    for (const path of ['/.env', '/assets/../.env', '/%2e%2e/.env']) {
      const response = await request(app).get(path);
      assert.ok(!response.text.includes('ne-doit-jamais-sortir'), path);
    }
  });

  it('garde /api comme une API JSON : jamais la page d\'accueil', async () => {
    const unknown = await request(app).get('/api/route-inconnue');
    assert.equal(unknown.status, 401);
    assert.match(unknown.headers['content-type'], /application\/json/);
    const health = await request(app).get('/api/health');
    assert.deepEqual(health.body, { status: 'ok' });
    // Méthode autre que GET hors /api : 404 JSON, pas index.html.
    const post = await request(app).post('/catalogue').set('Origin', TEST_ORIGIN);
    assert.equal(post.status, 404);
    assert.match(post.headers['content-type'], /application\/json/);
  });

  it('ajoute upgrade-insecure-requests en production (HTTPS)', async () => {
    const { app: production } = createTestApp({
      env: { FRONTEND_DIST_DIR: dist, NODE_ENV: 'production', FRONTEND_ORIGIN: 'https://bibliotheque.example.test' },
    });
    const response = await request(production).get('/');
    assert.ok(response.headers['content-security-policy'].includes('upgrade-insecure-requests'));
  });

  it("sans FRONTEND_DIST_DIR, l'API ne sert aucune page (développement)", async () => {
    const { app: apiOnly } = createTestApp();
    const response = await request(apiOnly).get('/');
    assert.equal(response.status, 404);
    assert.match(response.headers['content-type'], /application\/json/);
  });

  it('refuse de démarrer si FRONTEND_DIST_DIR ne contient pas de build', () => {
    assert.throws(
      () => loadAppConfig({
        NODE_ENV: 'test', FRONTEND_ORIGIN: TEST_ORIGIN, DATABASE_URL: 'postgres://u:p@localhost/b',
        SESSION_SECRET: 'x'.repeat(40), DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
        FRONTEND_DIST_DIR: join(dist, 'inexistant'),
      }),
      (error) => error instanceof ConfigError && error.message.includes('FRONTEND_DIST_DIR'),
    );
  });
});
