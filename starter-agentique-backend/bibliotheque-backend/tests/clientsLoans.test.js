// Tests d'intégration des clients et des emprunts (jalon 5, F4 et F5).
//
// Base jetable remplie par le seed, API connectée avec le rôle restreint et la
// même clé de chiffrement que le seed (pour déchiffrer puis masquer les
// numéros nationaux). Couvre : accès horizontal (AB1/AB4), données masquées
// (AB17), emprunts concurrents du même exemplaire, dates invalides, retours,
// réponses 404/409, mot de passe provisoire jamais journalisé.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, createPool } from '../src/db/pool.js';
import { CLIENTS, isbnFor, LIBRARIAN_EMAIL } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const secrets = createTestSeedSecrets();
const ALICE_DIGITS = '99130100105';
// Nouveau client fictif : numéro au mois 13 impossible, clé modulo 97 correcte.
const NEW_NATIONAL_NUMBER = '99.13.20-020.95';
const newClient = {
  nationalNumber: NEW_NATIONAL_NUMBER,
  lastName: 'Nouveau',
  firstName: 'Félix',
  street: 'Rue des Essais',
  number: '7A',
  postalCode: '1050',
  city: 'Ixelles',
  email: 'Felix.Nouveau@Example.test',
};

describe('Clients et emprunts', { skip }, () => {
  const { app, logLines } = createTestApp({ encryptionKey: secrets.encryptionKey });
  let tempDatabase;
  let librarianCookie;
  let aliceCookie;
  let aliceId;
  let temporaryPassword;
  // Mot de passe choisi par Félix à sa première connexion (fictif).
  const FELIX_PASSWORD = 'Felix-choisit-son-mot-de-passe';
  let createdClientId;

  const as = (cookie) => ({
    get: (url) => request(app).get(url).set('Cookie', cookie ?? ''),
    post: (url, body) => request(app).post(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '').send(body),
    put: (url, body) => request(app).put(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '').send(body),
    patch: (url, body) => request(app).patch(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '').send(body),
  });
  const librarian = () => as(librarianCookie);

  async function login(email, password = secrets.accountPassword) {
    return request(app).post('/api/auth/login').set('Origin', TEST_ORIGIN).send({ email, password });
  }
  const cookieOf = (response) => response.headers['set-cookie'][0].split(';')[0];

  // Date du jour décalée de `days`, au format AAAA-MM-JJ (UTC, comme la base
  // de test ; une marge d'un jour évite les cas limites autour de minuit).
  const isoDay = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
    librarianCookie = cookieOf(await login(LIBRARIAN_EMAIL));
    aliceCookie = cookieOf(await login(CLIENTS.alice.email));
    aliceId = (await librarian().get('/api/clients?q=alice')).body.items[0].id;
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  describe('droits', () => {
    it('refuse les routes du bibliothécaire à un visiteur (401) et à un client (403)', async () => {
      const routes = [
        ['get', '/api/clients'],
        ['get', `/api/clients/${'0'.repeat(8)}-0000-4000-8000-000000000000`],
        ['post', '/api/clients'],
        ['get', '/api/loans'],
        ['post', '/api/loans'],
        ['patch', '/api/loans/00000000-0000-4000-8000-000000000000/copies/00000000-0000-4000-8000-000000000000/return'],
      ];
      for (const [method, url] of routes) {
        assert.equal((await as(undefined)[method](url, {})).status, 401, url);
        assert.equal((await as(aliceCookie)[method](url, {})).status, 403, url);
      }
    });

    it("réserve /api/me et /api/me/loans aux clients (le bibliothécaire n'a pas de fiche)", async () => {
      assert.equal((await librarian().get('/api/me')).status, 403);
      assert.equal((await librarian().get('/api/me/loans')).status, 403);
    });
  });

  describe('fiches clients', () => {
    it("liste les clients sans numéro national ni adresse complète (AB17)", async () => {
      const response = await librarian().get('/api/clients?pageSize=100');
      assert.equal(response.status, 200);
      assert.equal(response.body.total, Object.keys(CLIENTS).length);
      assert.deepEqual(Object.keys(response.body.items[0]).sort(), ['city', 'email', 'firstName', 'id', 'lastName']);
      assert.ok(!JSON.stringify(response.body).includes(ALICE_DIGITS.slice(0, 6)), 'aucun numéro national');
    });

    it('recherche par nom sans accents, et par numéro national EXACT seulement', async () => {
      assert.deepEqual((await librarian().get('/api/clients?q=chloe')).body.items.map((c) => c.firstName), ['Chloé']);
      const exact = await librarian().get(`/api/clients?q=${encodeURIComponent(CLIENTS.alice.numeroNational)}`);
      assert.deepEqual(exact.body.items.map((c) => c.id), [aliceId]);
      // Un fragment ne doit rien révéler : pas de recherche « contient » sur un numéro chiffré.
      assert.equal((await librarian().get('/api/clients?q=99.13')).body.total, 0);
    });

    it('montre le détail avec le numéro national masqué, jamais en clair', async () => {
      const response = await librarian().get(`/api/clients/${aliceId}`);
      assert.equal(response.status, 200);
      assert.equal(response.body.maskedNationalNumber, `••••••••-${ALICE_DIGITS.slice(-3)}`);
      assert.ok(!JSON.stringify(response.body).includes(ALICE_DIGITS.slice(0, 8)));
      assert.equal((await librarian().get('/api/clients/pas-un-uuid')).status, 404);
      assert.equal((await librarian().get('/api/clients/00000000-0000-4000-8000-000000000000')).status, 404);
    });

    it('refuse les entrées invalides avec un message par champ', async () => {
      const response = await librarian().post('/api/clients', {
        ...newClient, nationalNumber: '99.13.20-020.96', postalCode: '123', email: 'pas-un-email', number: 'abc',
      });
      assert.equal(response.status, 400);
      assert.deepEqual(Object.keys(response.body.error.fields).sort(), ['email', 'nationalNumber', 'number', 'postalCode']);
      assert.equal((await librarian().post('/api/clients', { ...newClient, role: 'bibliothecaire' })).status, 400);
    });

    it('crée la fiche et le compte, avec un mot de passe provisoire montré une seule fois', async () => {
      const response = await librarian().post('/api/clients', newClient);
      assert.equal(response.status, 201);
      assert.equal(response.headers['cache-control'], 'no-store');
      assert.equal(response.body.client.email, 'felix.nouveau@example.test');
      assert.equal(response.body.client.maskedNationalNumber, '••••••••-095');
      assert.match(response.body.temporaryPassword, /^[A-Za-z0-9_-]{24}$/);
      temporaryPassword = response.body.temporaryPassword;
      createdClientId = response.body.client.id;

      // Mot de passe provisoire : valable 7 jours (audit OWASP 7.4).
      const days = (Date.parse(response.body.temporaryPasswordExpiresAt) - Date.now()) / 86_400_000;
      assert.ok(days > 6.9 && days <= 7, String(days));

      // Le client se connecte, doit d'abord choisir son mot de passe, puis ne
      // voit que sa fiche.
      const first = await login('felix.nouveau@example.test', temporaryPassword);
      assert.equal(first.body.user.mustChangePassword, true);
      assert.equal((await as(cookieOf(first)).get('/api/me')).status, 403);
      const changed = await as(cookieOf(first)).post('/api/auth/password', { currentPassword: temporaryPassword, newPassword: FELIX_PASSWORD });
      assert.equal(changed.status, 200);
      const cookie = cookieOf(changed);
      const me = await as(cookie).get('/api/me');
      assert.equal(me.body.id, createdClientId);
      assert.equal((await as(cookie).get('/api/me/loans')).body.total, 0);
    });

    it("refuse un doublon d'e-mail (casse ignorée, comptes bibliothécaire compris) ou de numéro national", async () => {
      const sameEmail = await librarian().post('/api/clients', { ...newClient, nationalNumber: '99.13.21-021.64', email: 'FELIX.nouveau@example.test' });
      assert.equal(sameEmail.status, 409);
      assert.ok(sameEmail.body.error.fields.email);
      const librarianEmail = await librarian().post('/api/clients', { ...newClient, nationalNumber: '99.13.21-021.64', email: LIBRARIAN_EMAIL });
      assert.equal(librarianEmail.status, 409);
      assert.ok(librarianEmail.body.error.fields.email);
      // Même numéro écrit autrement : même empreinte, donc doublon.
      const sameNumber = await librarian().post('/api/clients', { ...newClient, nationalNumber: '99132002095', email: 'autre@example.test' });
      assert.equal(sameNumber.status, 409);
      assert.ok(sameNumber.body.error.fields.nationalNumber);
    });

    it("modifie une fiche : l'e-mail de connexion suit, le numéro est conservé s'il est omis", async () => {
      const { nationalNumber, ...withoutNumber } = newClient;
      const response = await librarian().put(`/api/clients/${createdClientId}`, { ...withoutNumber, email: 'felix.renomme@example.test' });
      assert.equal(response.status, 200);
      assert.equal(response.body.maskedNationalNumber, '••••••••-095');
      assert.equal((await login('felix.renomme@example.test', FELIX_PASSWORD)).status, 200);
      assert.equal((await login('felix.nouveau@example.test', FELIX_PASSWORD)).status, 401);
      assert.equal(
        (await librarian().put('/api/clients/00000000-0000-4000-8000-000000000000', { ...withoutNumber, email: 'x@example.test' })).status,
        404,
      );
    });
  });

  describe('emprunts', () => {
    let loan;

    it('prête le premier exemplaire disponible du livre', async () => {
      const response = await librarian().post('/api/loans', { isbn: isbnFor(1), clientId: aliceId, loanDate: isoDay(-1) });
      assert.equal(response.status, 201);
      loan = response.body;
      assert.deepEqual(Object.keys(loan).sort(), ['client', 'copyId', 'copyNumber', 'isbn', 'loanDate', 'loanId', 'number', 'returnDate', 'title']);
      assert.equal(loan.copyNumber, 2, 'la copie 1 du livre 1 est déjà sortie');
      assert.equal(loan.returnDate, null);
      assert.match(loan.number, /^EMP-/);
    });

    it('refuse un exemplaire déjà sorti, un livre sans copie disponible, sans copie, ou retiré (409)', async () => {
      const body = { clientId: aliceId, loanDate: isoDay(-1) };
      assert.equal((await librarian().post('/api/loans', { ...body, isbn: isbnFor(1), copyId: loan.copyId })).status, 409);
      assert.equal((await librarian().post('/api/loans', { ...body, isbn: isbnFor(4) })).status, 409);
      assert.equal((await librarian().post('/api/loans', { ...body, isbn: isbnFor(9) })).status, 409);
      assert.equal((await librarian().post('/api/loans', { ...body, isbn: isbnFor(19) })).status, 409);
    });

    it("refuse un client ou un livre inconnu, un exemplaire d'un autre livre et une date future (400)", async () => {
      const unknown = await librarian().post('/api/loans', { isbn: isbnFor(98), clientId: '00000000-0000-4000-8000-000000000000', loanDate: isoDay(-1) });
      assert.deepEqual(Object.keys(unknown.body.error.fields).sort(), ['clientId', 'isbn']);
      const otherBook = await librarian().post('/api/loans', { isbn: isbnFor(3), clientId: aliceId, loanDate: isoDay(-1), copyId: loan.copyId });
      assert.ok(otherBook.body.error.fields.copyId);
      const future = await librarian().post('/api/loans', { isbn: isbnFor(3), clientId: aliceId, loanDate: isoDay(2) });
      assert.ok(future.body.error.fields.loanDate);
      const invalidDate = await librarian().post('/api/loans', { isbn: isbnFor(3), clientId: aliceId, loanDate: '2026-02-31' });
      assert.ok(invalidDate.body.error.fields.loanDate);
    });

    it("n'accepte qu'un seul de deux prêts simultanés du même exemplaire", async () => {
      const copies = (await librarian().get(`/api/books/${isbnFor(3)}/copies`)).body.items;
      const body = { isbn: isbnFor(3), clientId: aliceId, loanDate: isoDay(-1), copyId: copies[0].id };
      const responses = await Promise.all([librarian().post('/api/loans', body), librarian().post('/api/loans', body)]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
    });

    it("répartit deux prêts simultanés d'un même livre sur deux copies différentes, puis refuse le troisième", async () => {
      // Livre 6 : 2 copies, aucune sortie dans le seed.
      const body = { isbn: isbnFor(6), clientId: aliceId, loanDate: isoDay(-1) };
      const responses = await Promise.all([librarian().post('/api/loans', body), librarian().post('/api/loans', body)]);
      assert.deepEqual(responses.map((r) => r.status), [201, 201]);
      assert.notEqual(responses[0].body.copyId, responses[1].body.copyId);
      assert.equal((await librarian().post('/api/loans', body)).status, 409);
    });

    it('enregistre un retour par ligne, avec contrôle des dates', async () => {
      const url = `/api/loans/${loan.loanId}/copies/${loan.copyId}/return`;
      const before = await librarian().patch(url, { returnDate: isoDay(-30) });
      assert.ok(before.body.error.fields.returnDate, 'retour antérieur au prêt');
      const future = await librarian().patch(url, { returnDate: isoDay(2) });
      assert.ok(future.body.error.fields.returnDate, 'retour dans le futur');

      const response = await librarian().patch(url, { returnDate: isoDay(0) });
      assert.equal(response.status, 200);
      assert.equal(response.body.returnDate, isoDay(0));
      assert.equal((await librarian().patch(url, { returnDate: isoDay(0) })).status, 409, 'déjà rendu');
      assert.equal(
        (await librarian().patch(`/api/loans/${loan.loanId}/copies/00000000-0000-4000-8000-000000000000/return`, { returnDate: isoDay(0) })).status,
        404,
      );
      // L'exemplaire rendu redevient disponible.
      const copies = (await librarian().get(`/api/books/${isbnFor(1)}/copies`)).body.items;
      assert.equal(copies.find((copy) => copy.id === loan.copyId).available, true);
    });

    it("refuse un prêt antidaté dont la période englobe ou recouvre un prêt rendu (409)", async () => {
      // Livre 7 : copie 1 prêtée de J-30 à J-20 (seed), copie 2 jamais prêtée.
      const [copy1, copy2] = (await librarian().get(`/api/books/${isbnFor(7)}/copies`)).body.items;
      const body = { isbn: isbnFor(7), clientId: aliceId, copyId: copy1.id };
      const englobing = await librarian().post('/api/loans', { ...body, loanDate: isoDay(-35) });
      assert.equal(englobing.status, 409, 'période englobant [J-30, J-20]');
      assert.equal((await librarian().post('/api/loans', { ...body, loanDate: isoDay(-25) })).status, 409, 'chevauchement partiel');

      // Sans copie désignée, la copie 1 est écartée : la copie 2 est prise.
      const auto = await librarian().post('/api/loans', { isbn: isbnFor(7), clientId: aliceId, loanDate: isoDay(-25) });
      assert.equal(auto.status, 201);
      assert.equal(auto.body.copyId, copy2.id);

      // Le jour même du retour : permis (rendu puis reprêté).
      const sameDay = await librarian().post('/api/loans', { ...body, loanDate: isoDay(-20) });
      assert.equal(sameDay.status, 201);

      // Livre 1, copie 2 rendue aujourd'hui (test précédent) : un prêt daté d'hier est refusé.
      const yesterday = await librarian().post('/api/loans', { isbn: isbnFor(1), clientId: aliceId, loanDate: isoDay(-1), copyId: loan.copyId });
      assert.equal(yesterday.status, 409);
    });

    it('filtre les emprunts par statut et par client', async () => {
      const open = await librarian().get('/api/loans?status=open&pageSize=100');
      assert.ok(open.body.items.length > 0 && open.body.items.every((line) => line.returnDate === null));
      const closed = await librarian().get('/api/loans?status=closed&pageSize=100');
      assert.ok(closed.body.items.every((line) => line.returnDate !== null));
      const alice = await librarian().get(`/api/loans?clientId=${aliceId}&pageSize=100`);
      assert.ok(alice.body.items.every((line) => line.client.id === aliceId));
      assert.equal((await librarian().get('/api/loans?status=all')).status, 400);
    });
  });

  describe('espace client (AB1, AB4)', () => {
    it("ne renvoie que les emprunts du client connecté, au format du contrat", async () => {
      const mine = await as(aliceCookie).get('/api/me/loans?pageSize=100');
      assert.equal(mine.status, 200);
      const all = await librarian().get(`/api/loans?clientId=${aliceId}&pageSize=100`);
      assert.equal(mine.body.total, all.body.total);
      assert.deepEqual(Object.keys(mine.body.items[0]).sort(), ['category', 'copyNumber', 'id', 'isbn', 'loanDate', 'returnDate', 'title']);
    });

    it("refuse qu'un client désigne un autre client dans la requête", async () => {
      const bruno = (await librarian().get('/api/clients?q=bruno')).body.items[0];
      assert.equal((await as(aliceCookie).get(`/api/me/loans?clientId=${bruno.id}`)).status, 400);
      assert.equal((await as(aliceCookie).get(`/api/loans?clientId=${bruno.id}`)).status, 403);
    });

    it("renvoie sa propre fiche masquée via /api/me", async () => {
      const me = await as(aliceCookie).get('/api/me');
      assert.equal(me.body.id, aliceId);
      assert.equal(me.body.maskedNationalNumber, `••••••••-${ALICE_DIGITS.slice(-3)}`);
    });
  });

  it('ne journalise ni mot de passe provisoire, ni numéro national, ni e-mail', () => {
    const journal = logLines.join('\n');
    assert.ok(temporaryPassword && !journal.includes(temporaryPassword));
    assert.ok(!journal.includes(ALICE_DIGITS) && !journal.includes('99.13.20'));
    assert.ok(!journal.includes('@example.test'));
  });
});
