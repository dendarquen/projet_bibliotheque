// Mot de passe provisoire, changement et réinitialisation au guichet
// (audit OWASP du 2026-12-21, contrôle 7.4).
//
// Cas d'abus couverts : garder le mot de passe provisoire en appelant l'API
// directement ; « changer » pour le même ; deviner l'ancien depuis une session
// volée ; continuer avec une session ouverte avant un changement ; utiliser
// un provisoire expiré ; réinitialiser le compte d'un autre en tant que
// client ; mot de passe dans le journal.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, createPool, getPool } from '../src/db/pool.js';
import { CLIENTS, LIBRARIAN_EMAIL } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const secrets = createTestSeedSecrets();
// Numéro national fictif (mois 13 : n'existe pour personne) mais valide
// pour le contrôle de clé modulo 97.
function fictitiousNationalNumber(n) {
  const body = `991330${String(n).padStart(3, '0')}`;
  return `${body}${String(97 - Number(BigInt(body) % 97n)).padStart(2, '0')}`;
}
// Mots de passe fictifs choisis par les clients de test.
const CHOSEN = 'Un-mot-de-passe-bien-long';
const OTHER = 'Encore-un-autre-mot-de-passe';

describe('Mot de passe provisoire, changement et réinitialisation', { skip }, () => {
  // Limite de connexions par IP relevée : ce fichier se connecte souvent ; la
  // limite elle-même est testée dans auth.test.js.
  const { app, logLines } = createTestApp({ encryptionKey: secrets.encryptionKey, options: { loginRateLimit: { limit: 1000 } } });
  let tempDatabase;
  let librarianCookie;
  let counter = 0;

  const cookieOf = (response) => (response.headers['set-cookie'] ?? [''])[0].split(';')[0];
  const login = (email, password) =>
    request(app).post('/api/auth/login').set('Origin', TEST_ORIGIN).send({ email, password });
  const get = (url, cookie) => request(app).get(url).set('Cookie', cookie ?? '');
  const post = (url, cookie, body) => request(app).post(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '').send(body);
  const changePassword = (cookie, currentPassword, newPassword) =>
    post('/api/auth/password', cookie, { currentPassword, newPassword });

  // Inscrit un client fictif et renvoie { id, email, temporaryPassword }.
  async function newClient() {
    counter += 1;
    const email = `essai${counter}@example.test`;
    const response = await post('/api/clients', librarianCookie, {
      nationalNumber: fictitiousNationalNumber(counter), lastName: 'Essai', firstName: `N${counter}`,
      street: 'Rue des Essais', number: '1', postalCode: '1000', city: 'Bruxelles', email,
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return { id: response.body.client.id, email, temporaryPassword: response.body.temporaryPassword };
  }

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
    librarianCookie = cookieOf(await login(LIBRARIAN_EMAIL, secrets.accountPassword));
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  it("n'autorise, avec un mot de passe provisoire, que le changement de mot de passe", async () => {
    const client = await newClient();
    const response = await login(client.email, client.temporaryPassword);
    assert.equal(response.status, 200);
    assert.equal(response.body.user.mustChangePassword, true);
    const cookie = cookieOf(response);
    assert.equal((await get('/api/auth/me', cookie)).body.user.mustChangePassword, true);
    // Appels directs à l'API, sans passer par l'écran imposé : refusés.
    for (const [method, url] of [['get', '/api/me'], ['get', '/api/me/loans'], ['post', '/api/me/wishlists'], ['get', '/api/me/recommendations/quota']]) {
      const refused = method === 'get' ? await get(url, cookie) : await post(url, cookie, { isbns: [] });
      assert.equal(refused.status, 403, url);
      assert.equal(refused.body.error.code, 'PASSWORD_CHANGE_REQUIRED', url);
    }
    // Le catalogue public reste consultable.
    assert.equal((await get('/api/books', cookie)).status, 200);
  });

  it('refuse un changement mal formé, avec un mauvais mot de passe actuel, ou sans session', async () => {
    const client = await newClient();
    const cookie = cookieOf(await login(client.email, client.temporaryPassword));
    const cases = [
      [{ currentPassword: client.temporaryPassword, newPassword: 'court' }, 'newPassword'],
      [{ currentPassword: client.temporaryPassword, newPassword: client.temporaryPassword }, 'newPassword'],
      [{ currentPassword: client.temporaryPassword, newPassword: CHOSEN, role: 'bibliothecaire' }, 'role'],
      [{ newPassword: CHOSEN }, 'currentPassword'],
      [{ currentPassword: 'pas-le-bon-mot-de-passe', newPassword: CHOSEN }, 'currentPassword'],
    ];
    for (const [body, field] of cases) {
      const response = await post('/api/auth/password', cookie, body);
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.ok(response.body.error.fields[field], JSON.stringify(response.body));
    }
    assert.equal((await post('/api/auth/password', '', { currentPassword: 'x', newPassword: CHOSEN })).status, 401);
    const noOrigin = await request(app).post('/api/auth/password').set('Cookie', cookie)
      .send({ currentPassword: client.temporaryPassword, newPassword: CHOSEN });
    assert.equal(noOrigin.status, 403);
    // Toujours provisoire : rien n'a changé.
    assert.equal((await get('/api/me', cookie)).status, 403);
  });

  it('change le mot de passe : nouvelle session valide, ancien mot de passe et AUTRES sessions refusés', async () => {
    const client = await newClient();
    const first = cookieOf(await login(client.email, client.temporaryPassword));
    const second = cookieOf(await login(client.email, client.temporaryPassword));
    const response = await changePassword(first, client.temporaryPassword, CHOSEN);
    assert.equal(response.status, 200);
    assert.equal(response.body.user.mustChangePassword, false);
    const renewed = cookieOf(response);
    assert.notEqual(renewed, first, 'identifiant de session renouvelé');
    assert.equal((await get('/api/me', renewed)).status, 200);
    assert.equal((await get('/api/me', second)).status, 401, 'session ouverte avant le changement');
    assert.equal((await get('/api/me', first)).status, 401, 'ancien identifiant de session');
    assert.equal((await login(client.email, client.temporaryPassword)).status, 401);
    const again = await login(client.email, CHOSEN);
    assert.equal(again.status, 200);
    assert.equal(again.body.user.mustChangePassword, false);
    // Changement volontaire ensuite, toujours possible.
    assert.equal((await changePassword(cookieOf(again), CHOSEN, OTHER)).status, 200);
  });

  it('verrouille le compte et ferme la session après 5 mauvais mots de passe actuels', async () => {
    const client = await newClient();
    const cookie = cookieOf(await login(client.email, client.temporaryPassword));
    for (let i = 1; i <= 4; i++) assert.equal((await changePassword(cookie, `faux-${i}`, CHOSEN)).status, 400);
    const fifth = await changePassword(cookie, 'faux-5', CHOSEN);
    assert.equal(fifth.status, 401);
    assert.match(fifth.body.error.message, /verrouillé/);
    assert.equal((await get('/api/auth/me', cookie)).status, 401, 'session fermée');
    assert.equal((await login(client.email, client.temporaryPassword)).status, 401, 'compte verrouillé, même avec le bon mot de passe');
  });

  it('refuse un mot de passe provisoire expiré, à la connexion comme en cours de session', async () => {
    const client = await newClient();
    const cookie = cookieOf(await login(client.email, client.temporaryPassword));
    await getPool().query(
      "UPDATE compte SET mot_de_passe_provisoire_expire = now() - interval '1 minute' WHERE id_client = $1",
      [client.id],
    );
    assert.equal((await get('/api/auth/me', cookie)).status, 401);
    const expired = await login(client.email, client.temporaryPassword);
    assert.equal(expired.status, 401);
    assert.equal(expired.body.error.code, 'TEMPORARY_PASSWORD_EXPIRED');
    assert.match(expired.body.error.message, /guichet/);
    // Un MAUVAIS mot de passe garde le message générique : rien n'est révélé.
    const wrong = await login(client.email, 'pas-le-bon-mot-de-passe');
    assert.deepEqual(wrong.body.error, { code: 'UNAUTHENTICATED', message: 'Identifiants incorrects.' });
  });

  it('réinitialise au guichet : réservé au bibliothécaire, corps vide, ancien mot de passe et sessions annulés', async () => {
    const client = await newClient();
    const changed = await changePassword(cookieOf(await login(client.email, client.temporaryPassword)), client.temporaryPassword, CHOSEN);
    const clientSession = cookieOf(changed);
    const url = `/api/clients/${client.id}/password-reset`;

    assert.equal((await post(url, '')).status, 401);
    assert.equal((await post(url, clientSession)).status, 403, 'un client ne réinitialise aucun compte, même le sien');
    assert.equal((await post(url, librarianCookie, { password: 'impose' })).status, 400);
    assert.equal((await post(`${url}?email=x@example.test`, librarianCookie)).status, 400);
    assert.equal((await post('/api/clients/00000000-0000-4000-8000-000000000000/password-reset', librarianCookie)).status, 404);
    assert.equal((await post('/api/clients/abc/password-reset', librarianCookie)).status, 404);
    assert.equal((await request(app).post(url).set('Cookie', librarianCookie)).status, 403, 'sans Origin');

    const reset = await post(url, librarianCookie);
    assert.equal(reset.status, 200);
    assert.equal(reset.headers['cache-control'], 'no-store');
    assert.deepEqual(Object.keys(reset.body).sort(), ['temporaryPassword', 'temporaryPasswordExpiresAt']);
    assert.match(reset.body.temporaryPassword, /^[A-Za-z0-9_-]{24}$/);
    assert.equal((await get('/api/me', clientSession)).status, 401, 'session du client fermée');
    assert.equal((await login(client.email, CHOSEN)).status, 401, 'ancien mot de passe refusé');
    const fresh = await login(client.email, reset.body.temporaryPassword);
    assert.equal(fresh.status, 200);
    assert.equal(fresh.body.user.mustChangePassword, true);
  });

  it('lève le verrouillage lors de la réinitialisation (identité vérifiée au guichet)', async () => {
    const client = await newClient();
    for (let i = 0; i < 5; i++) await login(client.email, `faux-${i}`);
    assert.equal((await login(client.email, client.temporaryPassword)).status, 401);
    const reset = await post(`/api/clients/${client.id}/password-reset`, librarianCookie);
    assert.equal((await login(client.email, reset.body.temporaryPassword)).status, 200);
  });

  it("permet au bibliothécaire de changer son propre mot de passe (jamais provisoire)", async () => {
    const own = cookieOf(await login(LIBRARIAN_EMAIL, secrets.accountPassword));
    assert.equal((await get('/api/auth/me', own)).body.user.mustChangePassword, false);
    const changed = await changePassword(own, secrets.accountPassword, OTHER);
    assert.equal(changed.status, 200);
    assert.equal((await get('/api/clients', cookieOf(changed))).status, 200);
    assert.equal((await get('/api/clients', librarianCookie)).status, 401, 'autre session du bibliothécaire fermée');
    // Remise en état pour les tests suivants.
    const back = await changePassword(cookieOf(changed), OTHER, secrets.accountPassword);
    librarianCookie = cookieOf(back);
  });

  it('journalise changements et réinitialisations, sans aucun mot de passe', async () => {
    const journal = logLines.join('\n');
    for (const event of ['password_changed', 'password_reset', 'password_change_failure']) {
      assert.ok(journal.includes(`"${event}"`), event);
    }
    for (const secret of [CHOSEN, OTHER, secrets.accountPassword, 'pas-le-bon-mot-de-passe']) {
      assert.ok(!journal.includes(secret), 'mot de passe dans le journal');
    }
  });
});
