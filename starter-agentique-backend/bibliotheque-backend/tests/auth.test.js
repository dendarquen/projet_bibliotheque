// Tests d'intégration du parcours d'authentification (validation du jalon 3).
//
// Base jetable remplie par le seed, sessions RÉELLEMENT stockées dans
// PostgreSQL (connect-pg-simple), comptes fictifs. Couvre : connexion,
// restauration via /api/auth/me, régénération de session, déconnexion avec
// invalidation serveur, message d'échec unique (AB10), verrouillage par compte
// et limitation par IP (AB9), compte désactivé, expiration absolue, absence de
// données sensibles dans les sessions et les journaux.

import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import request from 'supertest';
import { closePool, createPool, getPool } from '../src/db/pool.js';
import { CLIENTS, LIBRARIAN_EMAIL } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { createPgSessionStore } from '../src/middlewares/session.js';
import { MAX_FAILED_LOGINS } from '../src/services/authService.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const secrets = createTestSeedSecrets();
const WRONG_PASSWORD = 'mauvais-mot-de-passe-fictif';

function cookieOf(response) {
  const header = response.headers['set-cookie']?.[0];
  return header ? header.split(';')[0] : undefined;
}

describe("Parcours d'authentification", { skip }, () => {
  let tempDatabase;
  let ownerDb;
  let store;
  let app;
  let logLines;

  const login = (email, password = secrets.accountPassword, target = app) =>
    request(target).post('/api/auth/login').set('Origin', TEST_ORIGIN).send({ email, password });

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
    store = createPgSessionStore(getPool());
    ({ app, logLines } = createTestApp({ sessionStore: store, options: { loginRateLimit: { limit: 1000 } } }));
    ownerDb = new pg.Client({ connectionString: tempDatabase.ownerUrl });
    await ownerDb.connect();
  });

  after(async () => {
    await store?.close();
    await ownerDb?.end();
    await closePool();
    await tempDatabase?.drop();
  });

  it('connecte un client et pose un cookie HttpOnly SameSite=Strict', async () => {
    const response = await login(CLIENTS.alice.email);
    assert.equal(response.status, 200);
    assert.equal(response.body.user.role, 'client');
    assert.equal(response.body.user.firstName, 'Alice');
    assert.match(response.body.user.id, /^[0-9a-f-]{36}$/);

    const header = response.headers['set-cookie'][0];
    assert.match(header, /HttpOnly/);
    assert.match(header, /SameSite=Strict/);
    // Le cookie ne contient qu'un identifiant opaque signé, aucune donnée.
    assert.ok(!header.includes('alice'));
  });

  it('restaure la session via GET /api/auth/me, rôle compris', async () => {
    const cookie = cookieOf(await login(LIBRARIAN_EMAIL));
    const response = await request(app).get('/api/auth/me').set('Cookie', cookie);
    assert.equal(response.status, 200);
    assert.equal(response.body.user.role, 'bibliothecaire');
    assert.equal(response.body.user.firstName, null);
  });

  it("régénère la session à la connexion (fixation de session)", async () => {
    const first = cookieOf(await login(CLIENTS.bruno.email));
    const second = await login(CLIENTS.bruno.email).set('Cookie', first);
    const secondCookie = cookieOf(second);
    assert.ok(secondCookie && secondCookie !== first);
    assert.equal((await request(app).get('/api/auth/me').set('Cookie', first)).status, 401);
    assert.equal((await request(app).get('/api/auth/me').set('Cookie', secondCookie)).status, 200);
  });

  it('déconnecte : session supprimée côté serveur, cookie effacé, ancien cookie refusé', async () => {
    const cookie = cookieOf(await login(CLIENTS.chloe.email));
    const { rows: [before] } = await ownerDb.query('SELECT count(*)::int AS n FROM session');

    const response = await request(app).post('/api/auth/logout').set('Origin', TEST_ORIGIN).set('Cookie', cookie);
    assert.equal(response.status, 204);
    assert.match(response.headers['set-cookie'][0], /Expires=Thu, 01 Jan 1970/);

    const { rows: [afterLogout] } = await ownerDb.query('SELECT count(*)::int AS n FROM session');
    assert.equal(afterLogout.n, before.n - 1);
    // Rejouer l'ancien cookie (copié par un tiers) ne donne plus accès.
    assert.equal((await request(app).get('/api/auth/me').set('Cookie', cookie)).status, 401);
  });

  it('répond exactement pareil pour un e-mail inconnu et un mauvais mot de passe (AB10)', async () => {
    const unknown = await login('personne@example.test', WRONG_PASSWORD);
    const wrong = await login(CLIENTS.alice.email, WRONG_PASSWORD);
    assert.equal(unknown.status, 401);
    assert.deepEqual(unknown.body, wrong.body);
    assert.deepEqual(wrong.body, { error: { code: 'UNAUTHENTICATED', message: 'Identifiants incorrects.' } });
    await login(CLIENTS.alice.email); // remet le compteur d'Alice à zéro
  });

  it(`verrouille un compte après ${MAX_FAILED_LOGINS} échecs, même avec le bon mot de passe ensuite (AB9)`, async () => {
    for (let attempt = 0; attempt < MAX_FAILED_LOGINS; attempt += 1) {
      assert.equal((await login(CLIENTS.emma.email, WRONG_PASSWORD)).status, 401);
    }
    const locked = await login(CLIENTS.emma.email);
    assert.equal(locked.status, 401, 'le bon mot de passe doit être refusé pendant le verrouillage');
    assert.equal(locked.body.error.message, 'Identifiants incorrects.');

    // Fin du verrouillage simulée : le bon mot de passe passe et remet à zéro.
    await ownerDb.query("UPDATE compte SET verrouille_jusqu_a = now() - interval '1 second' WHERE email = $1", [CLIENTS.emma.email]);
    assert.equal((await login(CLIENTS.emma.email)).status, 200);
    const { rows: [row] } = await ownerDb.query('SELECT echecs_connexion, verrouille_jusqu_a FROM compte WHERE email = $1', [CLIENTS.emma.email]);
    assert.equal(row.echecs_connexion, 0);
    assert.equal(row.verrouille_jusqu_a, null);
  });

  it('ne reverrouille pas immédiatement après expiration du verrou (compteur repart de 1)', async () => {
    await ownerDb.query(
      "UPDATE compte SET echecs_connexion = $2, verrouille_jusqu_a = now() - interval '1 second' WHERE email = $1",
      [CLIENTS.emma.email, MAX_FAILED_LOGINS],
    );
    await login(CLIENTS.emma.email, WRONG_PASSWORD);
    assert.equal((await login(CLIENTS.emma.email)).status, 200);
  });

  it("révoque immédiatement la session d'un compte désactivé", async () => {
    const cookie = cookieOf(await login(CLIENTS.david.email));
    await ownerDb.query('UPDATE compte SET actif = false WHERE email = $1', [CLIENTS.david.email]);
    assert.equal((await request(app).get('/api/auth/me').set('Cookie', cookie)).status, 401);
    assert.equal((await login(CLIENTS.david.email)).status, 401);
    await ownerDb.query('UPDATE compte SET actif = true WHERE email = $1', [CLIENTS.david.email]);
  });

  it("expire la session après la durée absolue, même en cas d'activité", async () => {
    const { app: shortApp } = createTestApp({ sessionStore: store, options: { absoluteTimeoutMs: 500 } });
    const cookie = cookieOf(await login(CLIENTS.alice.email, secrets.accountPassword, shortApp));
    assert.equal((await request(shortApp).get('/api/auth/me').set('Cookie', cookie)).status, 200);
    await sleep(700);
    assert.equal((await request(shortApp).get('/api/auth/me').set('Cookie', cookie)).status, 401);
  });

  it('limite les tentatives par IP avec 429 RATE_LIMITED (AB9)', async () => {
    const { app: limitedApp } = createTestApp({ sessionStore: store, options: { loginRateLimit: { limit: 3 } } });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await login('personne@example.test', WRONG_PASSWORD, limitedApp);
    }
    const limited = await login('personne@example.test', WRONG_PASSWORD, limitedApp);
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, 'RATE_LIMITED');
  });

  it('ne stocke en session ni e-mail ni nom', async () => {
    const { rows } = await ownerDb.query('SELECT sess::text AS sess FROM session');
    assert.ok(rows.length > 0);
    for (const row of rows) {
      assert.ok(!row.sess.includes('@'), 'e-mail trouvé en session');
      assert.ok(!row.sess.includes('Alice'), 'prénom trouvé en session');
    }
  });

  it("n'écrit dans les journaux ni mot de passe, ni e-mail, ni cookie, mais trace les échecs", () => {
    const journal = logLines.join('\n');
    assert.ok(!journal.includes(secrets.accountPassword), 'mot de passe journalisé');
    assert.ok(!journal.includes(WRONG_PASSWORD), 'mot de passe erroné journalisé');
    assert.ok(!journal.includes('@example.test'), 'e-mail journalisé');
    assert.ok(!journal.includes('bibliotheque.sid='), 'cookie journalisé');
    const failures = logLines.map((line) => JSON.parse(line)).filter((entry) => entry.event === 'login_failure');
    assert.ok(failures.some((entry) => entry.reason === 'unknown_account'));
    assert.ok(failures.some((entry) => entry.reason === 'account_locked'));
  });
});
